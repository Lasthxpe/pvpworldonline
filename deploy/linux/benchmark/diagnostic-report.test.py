import importlib.util
import json
import pathlib
import sys
import tempfile
import unittest
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('report',pathlib.Path(__file__).with_name('diagnostic-report.py'))
report=importlib.util.module_from_spec(spec);spec.loader.exec_module(report)

class Reports(unittest.TestCase):
    def fixture(self,repeats=5,ratio=1):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup);root=pathlib.Path(tmp.name);e=root/'evidence';e.mkdir()
        for i in range(1,repeats+1):
            for arm in ['a','b']:
                id=f'r{i}-n30-{arm}';enabled=arm=='b';v=ratio if enabled else 1
                r=dict(id=id,players=30,imageId='immutable',diagnosticEnabled=enabled,planSHA='plan',expectedSubmittedSHA='submitted',workloadMatched=True,errors=[],timeouts=0,disconnects=0,metrics={'ack':{'p95':134*v},'fullStateGap':{'mean':323*v}},serverAfter={'measures':{'tick.interval':{'mean':258*v}},'cpu':{'oneCorePercent':496*v}})
                (e/(id+'.json')).write_text(json.dumps(r))
                if enabled:
                    files=['server.js','backend/store.js','backend/broadcast.js','backend/interest.js','sync-protocol.js','backend/world-stream.js']
                    d=dict(format=1,run={'id':id,'imageId':'immutable'},window={'elapsedMs':60000},measures={},pendingPhaseWallMs={'publicationCompletion':30000},effectiveHz={'executed':3.9},threads=[{'role':'main','available':True}],cpu={},counters={},boundaryExcluded={},sourceTransforms=[{'file':'/app/'+f} for f in files])
                    (e/(id+'-diagnostics.json')).write_text(json.dumps(d))
        return root
    def test_matched_pairs(self):
        r=report.summarize(self.fixture());self.assertEqual(r['pairedOverhead'][0]['verdict'],'PASS');self.assertEqual(len(r['runs']),5);self.assertFalse(r['runs'][0]['nativeThreadCoverage'])
    def test_insufficient_repeats(self):self.assertEqual(report.summarize(self.fixture(1))['pairedOverhead'][0]['verdict'],'NEED_5_REPEATS')
    def test_excess_overhead(self):self.assertEqual(report.summarize(self.fixture(ratio=1.1))['pairedOverhead'][0]['verdict'],'OVERHEAD_REVIEW_REQUIRED')
    def mutate(self,root,file,fn):
        p=root/'evidence'/file;d=json.loads(p.read_text());fn(d);p.write_text(json.dumps(d))
    def test_invalid_run(self):
        r=self.fixture();self.mutate(r,'r1-n30-b.json',lambda d:d.update(timeouts=1))
        with self.assertRaises(ValueError):report.summarize(r)
    def test_changed_workload(self):
        r=self.fixture();self.mutate(r,'r1-n30-b.json',lambda d:d.update(planSHA='different'))
        with self.assertRaises(ValueError):report.summarize(r)
    def test_missing_hook(self):
        r=self.fixture();self.mutate(r,'r1-n30-b-diagnostics.json',lambda d:d.update(sourceTransforms=[]))
        with self.assertRaises(ValueError):report.summarize(r)
    def test_mismatched_evidence(self):
        r=self.fixture();self.mutate(r,'r1-n30-b-diagnostics.json',lambda d:d.update(run={'id':'other'}))
        with self.assertRaises(ValueError):report.summarize(r)

if __name__=='__main__':unittest.main()
