#!/usr/bin/env python3
"""Docker CLI fixture: no socket, game, production data or performance claims."""
import json
import os
import pathlib
import re
import sys
sys.stdout.reconfigure(newline='\n')
root=pathlib.Path(os.environ['BENCH_FIXTURE']); file=root/'state.json'; a=sys.argv[1:]; case=os.environ.get('TEST_CASE','ok')
s=json.loads(file.read_text()) if file.exists() else {'containers':{},'network':None,'next':1,'appOrder':[]}
def save():file.write_text(json.dumps(s))
def ident():
    value=hex(s['next'])[2:].zfill(64);s['next']+=1;return value
def flag(k):return a[a.index(k)+1]
def host(p):
    if os.name=='nt' and re.match(r'^/[a-zA-Z]/',p):return pathlib.Path(p[1].upper()+':/'+p[3:])
    return pathlib.Path(p)
def fail(msg):print(msg,file=sys.stderr);sys.exit(1)
def inspect(name):
    if name not in s['containers']:fail('No fixture container')
    return s['containers'][name]
def binds():
    result=[]
    for i,x in enumerate(a):
        if x=='-v':
            src,dst,*opt=a[i+1].split(':');result.append({'Type':'bind','Source':src,'Destination':dst,'RW':'ro' not in opt})
    return result
def mount(mounts,dest):return host(next(m['Source'] for m in mounts if m['Destination']==dest))
with (root/'commands.jsonl').open('a') as f:f.write(json.dumps(a)+'\n')
if 'compose' in a or 'prune' in a or any('pvpworld_postgres' in x for x in a):fail('Production operation blocked')
if a[:2]==['ps','-aq']:
    name=a[-1].removeprefix('name=^/').removesuffix('$')
    if name in s['containers']:print(s['containers'][name]['Id'])
elif a[:2]==['network','ls']:
    if s['network']:print(s['network']['Id'])
elif a[:2]==['image','inspect']:print('sha256:'+'d'*64)
elif a[:2]==['network','create']:
    labels=dict(x.split('=',1) for i,x in enumerate(a) if i and a[i-1]=='--label')
    s['network']={'Id':ident(),'Name':a[-1],'Labels':labels};save();print(s['network']['Id'])
elif a[:2]==['network','inspect']:print(json.dumps([s['network']]))
elif a[:2]==['network','rm']:
    assert a[2]==s['network']['Id'];assert not s['containers'];s['network']=None;save()
elif a[0]=='inspect':
    r=inspect(a[1])
    print(json.dumps({'image':r['Image'],'memory':0,'swap':0,'nanoCPUs':0}) if '--format' in a else json.dumps([r]))
elif a[0]=='run':
    assert '--user' not in a,'Regression: image default user overridden'
    name=flag('--name'); labels=dict(x.split('=',1) for i,x in enumerate(a) if i and a[i-1]=='--label')
    image=next(x for x in a if re.fullmatch(r'sha256:[a-f0-9]{64}',x)); mounts=binds()
    if name=='pvp-bench-db':mounts=[{'Type':'volume','Name':'a'*64,'Destination':'/var/lib/postgresql/data'}]
    else:assert flag('--group-add')=='1001','Host group missing'
    r={'Id':ident(),'Name':'/'+name,'Image':image,'Config':{'Labels':labels},'HostConfig':{'NetworkMode':flag('--network'),'Privileged':False},'Mounts':mounts}
    if '-d' in a:
        s['containers'][name]=r
        if name=='pvp-bench-app':s['appOrder'].append(image)
        save();print(r['Id'])
    else:
        op=a[-1].split('/')[-1]
        if case=='foreign-cleanup' and op=='fingerprint.mjs':
            r['Config']['Labels']['pvpworld.run']='f'*32;s['containers'][name]=r;save();fail('Injected ambiguous cleanup')
        if case=='fingerprint-fail' and op=='fingerprint.mjs':fail('Injected fingerprint failure')
        if op=='access-check.mjs':
            out=mount(mounts,'/study');probe='evidence/access-'+str(s['next'])+'.json';(out/probe).write_text('{"hostUID":1001}')
            print(json.dumps({'uid':1000,'gid':1000,'groups':[1000,1001],'hostUID':1001,'hostReadableProbe':probe,'codeReadable':True}))
        elif op=='fingerprint.mjs':
            text=(mount(mounts,'/bench')/'fingerprint.mjs').read_text().split('const hashes=')[0]
            names=re.findall(r"'([^']+(?:\.js|\.json))'",text)
            print(json.dumps({'node':'v24.22.3','geography':{'sha256':'f'*64},'code':{x:'f'*64 for x in names}}))
        elif op=='seed.mjs':
            p=mount(mounts,'/runbench');(p/'clients.json').write_text('[]');(p/'seed-summary.json').write_text('{"players":100}')
        elif op=='rebase.mjs':
            p=mount(mounts,'/runbench');(p/'fixture-synthetic.json').write_text('{"normalizedStateHash":"same-frozen-fixture"}')
        elif op=='driver.mjs':
            out=mount(mounts,'/study');run=json.loads((mount(mounts,'/runmeta')/'metadata.json').read_text())
            if case=='driver-fail':(out/'evidence'/('failure-'+run['id']+'.json')).write_text('{}');sys.exit(143)
            result={**run,'planSHA':'synthetic-plan','expectedSubmittedSHA':'synthetic-submitted','metrics':{'ack':{'p50':1,'p95':2,'p99':3},'fullStateGap':{'mean':323}},'workloadMatched':True,'errors':[],'timeouts':0,'disconnects':0,'serverAfter':{'state':{'ai':0},'profilingAllowed':False,'elapsedMs':60000,'cpu':{'oneCorePercent':496},'measures':{'tick.interval':{'n':3600,'mean':258}}},'fullFrames':run['players']*60,'measurementSeconds':60}
            if run.get('diagnosticEnabled'):
                assert 'BENCH_DIAGNOSTICS=1' in a
                files=['server.js','backend/store.js','backend/broadcast.js','backend/interest.js','sync-protocol.js','backend/world-stream.js']
                d=dict(format=1,kind='synthetic CLI fixture; not performance evidence',run=run,window={'elapsedMs':60000},measures={},pendingPhaseWallMs={},effectiveHz={},threads=[],cpu={},counters={},boundaryExcluded={},sourceTransforms=[{'file':'/app/'+f} for f in files])
                (out/'evidence'/(run['id']+'-diagnostics.json')).write_text(json.dumps(d))
            (out/'evidence'/(run['id']+'.json')).write_text(json.dumps(result));print('{"synthetic":true}')
        else:fail('Unexpected Node helper')
        save()
elif a[0]=='exec':
    assert a[1:3]==['--user','postgres'];b=a[3:];b=b[1:] if b[0]=='-i' else b
    assert b[0]=='pvp-bench-db';command=b[1]
    if command=='pg_dump':print('synthetic frozen dump')
    elif command=='pg_restore':assert sys.stdin.read()=='synthetic frozen dump\n'
    elif command=='psql':print('{}')
    elif command=='cat':print('usage_usec 0')
    elif command!='pg_isready':fail('Unexpected DB command')
elif a[0]=='rm':
    cid=a[-1];name=next(k for k,v in s['containers'].items() if v['Id']==cid)
    assert ('-v' in a)==(name=='pvp-bench-db')
    del s['containers'][name];save()
elif a[0]=='logs':print('Synthetic log')
elif a[0]=='stats':print('Synthetic stats')
else:fail('Unexpected Docker operation')
