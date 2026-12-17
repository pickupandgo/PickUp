"""Deliver rehearsal SQS scan results to the authenticated loopback callback."""

import http.client
import logging
import os
from pathlib import Path
from time import sleep

REGION = "ap-south-1"
QUEUE = (
    "https://sqs.ap-south-1.amazonaws.com/332778515071/"
    "multipleride-rehearsal-guardduty-results"
)
CALLBACK = "/v1/onboarding/guardduty/events"
MAX_BODY_BYTES = 64 * 1024


def post_event(body, token):
    backend = http.client.HTTPConnection("127.0.0.1", 23110, timeout=10)
    try:
        backend.request("POST", CALLBACK, body, {
            "Content-Type": "application/json",
            "x-multipleride-guardduty-token": token,
        })
        return backend.getresponse().status
    finally:
        backend.close()


def forward_message(sqs, message, token, post=post_event):
    body = message["Body"].encode("utf-8")
    if not 0 < len(body) <= MAX_BODY_BYTES:
        logging.warning("GuardDuty event exceeded relay body limits")
        return
    try:
        status = post(body, token)
    except (OSError, http.client.HTTPException):
        logging.warning("GuardDuty callback transport failed")
        return
    if status != 202:
        logging.warning("GuardDuty callback returned HTTP %d", status)
        return
    sqs.delete_message(QueueUrl=QUEUE, ReceiptHandle=message["ReceiptHandle"])


def main():
    import boto3
    from botocore.config import Config
    from botocore.exceptions import BotoCoreError, ClientError

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    credentials = Path(os.environ["CREDENTIALS_DIRECTORY"])
    token = (credentials / "event-token").read_text(encoding="ascii").strip()
    if len(token) < 32 or not token.isascii() or not token.isalnum():
        raise SystemExit("Invalid GuardDuty callback credential")
    os.environ["AWS_SHARED_CREDENTIALS_FILE"] = str(credentials / "aws-credentials")
    sqs = boto3.Session(profile_name="default").client(
        "sqs",
        region_name=REGION,
        config=Config(connect_timeout=4, read_timeout=25, retries={"total_max_attempts": 2}),
    )
    while True:
        try:
            result = sqs.receive_message(QueueUrl=QUEUE, MaxNumberOfMessages=1, WaitTimeSeconds=20)
            for message in result.get("Messages", ()):
                forward_message(sqs, message, token)
        except (BotoCoreError, ClientError):
            logging.warning("GuardDuty relay could not access the rehearsal queue")
            sleep(5)


if __name__ == "__main__":
    main()
