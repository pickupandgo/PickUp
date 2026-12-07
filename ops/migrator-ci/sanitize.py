import pathlib,re,sys
t=sys.stdin.read()[-100000:]
p=pathlib.Path(sys.argv[1])
if p.exists():
    for password in p.read_text().splitlines():
        if password:
            t=t.replace(password,'[DUMMY REDACTED]')
t=re.sub(r'postgres(?:ql)?://[^\s"\']+','[DATABASE URI REDACTED]',t)
print(t,end='')
