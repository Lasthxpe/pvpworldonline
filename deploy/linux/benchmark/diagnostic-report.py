#!/usr/bin/env python3
"""Read new aggregate-only diagnostics; never read private client/config files."""
import json
import pathlib
import statistics
import sys


def summarize(root):
    root=pathlib.Path(root); runs=[]; grouped={}
    for p in sorted((root/'evidence').glob('r*-n*-?.json')):
        r=json.loads(p.read_text()); valid=bool(r.get('workloadMatched')) and not r.get('errors') and not r.get('timeouts') and not r.get('disconnects')
        if not valid:raise ValueError('Invalid benchmark run retained: '+p.name)
        key=(r['players'],r['imageId']);grouped.setdefault(key,{'off':[],'on':[]})['on' if r.get('diagnosticEnabled') else 'off'].append(r)
        if not r.get('diagnosticEnabled'):continue
        f=p.with_name(p.stem+'-diagnostics.json')
        d=json.loads(f.read_text());metrics=d['measures'];elapsed=d['window']['elapsedMs']; phases=d['pendingPhaseWallMs']
        if d.get('format')!=1 or elapsed<=0:raise ValueError('Invalid diagnostic window')
        required={'/app/server.js','/app/backend/store.js','/app/backend/broadcast.js','/app/backend/interest.js','/app/sync-protocol.js','/app/backend/world-stream.js'}
        if not required.issubset({v['file'] for v in d.get('sourceTransforms',[])}):raise ValueError('Incomplete source hook coverage: '+p.name)
        if d.get('run',{}).get('id')!=r['id'] or d['run'].get('imageId')!=r['imageId']:raise ValueError('Diagnostic identity mismatch')
        ranking=sorted([{'stage':stage,'busyMs':ms,'fractionOfWindow':ms/elapsed} for stage,ms in phases.items()],key=lambda v:-v['busyMs'])
        runs.append({'id':r['id'],'imageId':r['imageId'],'window':d['window'],'effectiveHz':d['effectiveHz'],'gateOccupancyRanking':ranking,'mainAndWorkerCPU':d['threads'],'processCPU':d['cpu'],'counters':d['counters'],'stageTimings':metrics,'boundaryExcluded':d['boundaryExcluded'],'nativeThreadCoverage':{t['role'] for t in d['threads']}=={'main','tiles','routing'} and all(t['available'] for t in d['threads']),
          'falsifiers':{'publicationGate':'Low publicationCompletion occupancy and few publication-phase skips weaken this explanation; check timer lateness too.','synchronousBroadcast':'Low preparation/interest/encoding/assembly wall and CPU weaken this explanation; inspect transport backpressure.','persistence':'Low store.prepare/SQL transaction occupancy weakens this explanation; query wall includes callback delays, not only PostgreSQL work.','workerContention':'Low main runqueue delay and low worker/native background CPU weaken contention; process CPU is not main-thread CPU.'}})
    if not runs:raise ValueError('No diagnostic evidence: do not treat ordinary runs as diagnostic proof')
    checks=[]
    for (players,image),arms in grouped.items():
        if not arms['off'] or not arms['on']:continue
        if any(not r.get('planSHA') or not r.get('expectedSubmittedSHA') or r.get('planSHA')!=arms['off'][0].get('planSHA') or r.get('expectedSubmittedSHA')!=arms['off'][0].get('expectedSubmittedSHA') for r in arms['off']+arms['on']):raise ValueError('Overhead arms have missing/different workloads')
        extract={'ackP95':lambda r:r['metrics']['ack']['p95'],'tickIntervalMean':lambda r:r['serverAfter']['measures']['tick.interval']['mean'],'stateGapMean':lambda r:r['metrics']['fullStateGap']['mean'],'processCPU':lambda r:r['serverAfter']['cpu']['oneCorePercent']}
        ratios={}
        for name,fn in extract.items():
            off=[fn(r) for r in arms['off']];on=[fn(r) for r in arms['on']];a=statistics.median(off);b=statistics.median(on)
            ratios[name]={'offMedian':a,'onMedian':b,'onOverOff':b/a if a else None,'offMin':min(off),'offMax':max(off),'onMin':min(on),'onMax':max(on),'offCV':statistics.pstdev(off)/statistics.mean(off) if statistics.mean(off) else None,'onCV':statistics.pstdev(on)/statistics.mean(on) if statistics.mean(on) else None}
        enough=min(len(arms['off']),len(arms['on']))>=5
        verdict='PASS' if enough and all(v['onOverOff'] is not None and v['onOverOff']<=1.03 for v in ratios.values()) else ('NEED_5_REPEATS' if not enough else 'OVERHEAD_REVIEW_REQUIRED')
        checks.append({'players':players,'imageId':image,'offRuns':len(arms['off']),'onRuns':len(arms['on']),'ratios':ratios,'verdict':verdict})
    return {'format':1,'kind':'diagnostic observation; no optimization or production change','runs':runs,'pairedOverhead':checks,'notes':['Stage scopes are nested: do not sum parent and child timers.','Histograms report upper-bound quantiles; SQL JSON and thread CPU have explicit sampling.','Legacy ACK cohort includes drained completions; diagnostic file also has server-window ACK completion summary.','Native CPU/runqueue snapshots use the main measurement boundaries; GC observer delivery may lag.']}


if __name__=='__main__':
    try:
        root=pathlib.Path(sys.argv[1]);result=summarize(root);out=root/'diagnostic-report.json'
        with out.open('x',encoding='utf8') as f:json.dump(result,f,indent=2)
        print('Diagnostic report: '+str(out))
        for check in result['pairedOverhead']:print('Paired overhead: '+check['verdict'])
    except (ValueError,OSError,KeyError,TypeError) as e:
        print('Diagnostic report failed: '+str(e),file=sys.stderr);sys.exit(1)
