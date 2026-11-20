#!/usr/bin/env python3
"""Python shim ONLY for CLI fixtures, simulates host UID 1001 without root."""
import os
import pathlib
import re
import runpy
import sys
sys.dont_write_bytecode=True
sys.stdout.reconfigure(newline='\n')
def native(p):
    if os.name=='nt' and re.match(r'^/[a-zA-Z]/',p):return p[1].upper()+':/'+p[3:]
    return p
args=sys.argv[1:];script=args[0]
if script=='-c':
    code=args[1];sys.argv=['-c',*args[2:]];exec(compile(code,'<fixture-command>','exec'))
else:
    script=native(script)
    rest=args[1:]
    special=pathlib.Path(script).name
    if not (special=='fixture.py' or special=='ownership.py' and rest[0]=='owned'):
        rest=[native(v) for v in rest]
    if special=='ownership.py' and rest[0]=='prepare':
        os.getuid=lambda:1001;os.getgid=lambda:1001;os.chown=lambda *a:None
    sys.argv=[script,*rest]
    if script=='-':exec(compile(sys.stdin.read(),'<fixture-stdin>','exec'))
    else:runpy.run_path(script,run_name='__main__')
