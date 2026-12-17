import unittest
from unittest.mock import Mock

from guardduty_relay import QUEUE, forward_message


class GuardDutyRelayTests(unittest.TestCase):
    def setUp(self):
        self.sqs = Mock()
        self.message = {"Body": '{"fixture": true}', "ReceiptHandle": "fixture-receipt"}
        self.token = "fixture-token"

    def test_acknowledges_only_accepted_deliveries(self):
        post = Mock(return_value=202)
        forward_message(self.sqs, self.message, self.token, post)
        post.assert_called_once_with(b'{"fixture": true}', self.token)
        self.sqs.delete_message.assert_called_once_with(
            QueueUrl=QUEUE, ReceiptHandle="fixture-receipt",
        )

    def test_rejected_or_failed_delivery_remains_in_sqs(self):
        for post in (Mock(return_value=403), Mock(return_value=503), Mock(side_effect=TimeoutError)):
            with self.subTest(post=post), self.assertLogs(level="WARNING"):
                forward_message(self.sqs, self.message, self.token, post)
            self.sqs.delete_message.assert_not_called()

    def test_empty_event_is_not_forwarded_or_acknowledged(self):
        post = Mock()
        with self.assertLogs(level="WARNING"):
            forward_message(self.sqs, {**self.message, "Body": ""}, self.token, post)
        post.assert_not_called()
        self.sqs.delete_message.assert_not_called()
