#!/usr/bin/env python3
import importlib.util
import json
import os
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('ownership', pathlib.Path(__file__).with_name('ownership.py'))
ownership = importlib.util.module_from_spec(spec); spec.loader.exec_module(ownership)


class PermissionsTest(unittest.TestCase):
    def test_different_uid_workspace_is_group_shared_without_chowning_to_image(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp); scripts=root/'scripts'; scripts.mkdir()
            (scripts/'controlled.json').write_text('{"unchanged":true}')
            (scripts/'loader.mjs').write_text('// original private checkout')
            original=(scripts/'loader.mjs').stat().st_mode
            with patch.object(os,'getuid',return_value=1001,create=True), patch.object(os,'getgid',return_value=1001,create=True), patch.object(os,'chown',create=True) as chown, patch.object(os,'chmod') as chmod:
                ownership.prepare(str(root/'output'),str(scripts),'controlled')
                self.assertTrue(all(c.args[1:]==(1001,1001) for c in chown.call_args_list))
                modes={str(c.args[0]):c.args[1] for c in chmod.call_args_list}
                self.assertEqual(modes[str(root/'output/private')],0o2770)
                self.assertEqual(modes[str(root/'output/helpers')],0o2750)
                self.assertEqual(modes[str(root/'output/config.json')],0o640)
                self.assertNotIn(str(scripts/'loader.mjs'),modes)
            self.assertEqual((scripts/'loader.mjs').stat().st_mode,original)
            self.assertEqual((root/'output/helpers/loader.mjs').read_bytes(),(scripts/'loader.mjs').read_bytes())
            self.assertEqual((root/'output/config.json').read_bytes(),(scripts/'controlled.json').read_bytes())

    def test_existing_evidence_never_reused_or_modified(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=pathlib.Path(tmp); (p/'sentinel').write_text('previous evidence')
            with patch.object(os,'getuid',return_value=1001,create=True), patch.object(os,'getgid',return_value=1001,create=True):
                with self.assertRaises(ValueError): ownership.prepare(str(p),tmp,'controlled')
            self.assertEqual((p/'sentinel').read_text(),'previous evidence')

    def test_root_rejected(self):
        with patch.object(os,'getuid',return_value=0,create=True), patch.object(os,'getgid',return_value=0,create=True):
            with self.assertRaises(ValueError): ownership.prepare('/tmp/unused','/tmp','controlled')

    def test_application_never_overrides_image_user(self):
        text=pathlib.Path(__file__).with_name('run.sh').read_text()
        for line in text.splitlines():
            if 'docker run ' in line: self.assertNotIn('--user',line)
        self.assertIn('--group-add "$host_gid"',text)
        self.assertIn('docker exec --user postgres -i pvp-bench-db pg_restore',text)
        self.assertNotIn('docker cp ',text)
        self.assertIn("trap 'exit 130' INT",text); self.assertIn("trap 'exit 143' TERM",text)


class CleanupTest(unittest.TestCase):
    token='a'*32; image='sha256:'+'b'*64; out='/fresh/benchmark'
    def container(self,name='pvp-bench-app'):
        return [{'Id':'c'*64,'Name':'/'+name,'Image':self.image,'Config':{'Labels':{'pvpworld.role':'linux-benchmark','pvpworld.run':self.token}},'HostConfig':{'NetworkMode':'pvp-bench-isolated','Privileged':False},'Mounts':[{'Type':'bind','Source':self.out+'/private','Destination':'/runbench'}]}]
    def check(self,r,name='pvp-bench-app'):
        return ownership.owned(r,'container',name,self.token,self.out,[self.image])
    def test_owned_container_and_network(self):
        self.assertEqual(self.check(self.container()),'c'*64)
        net=[{'Id':'d'*64,'Name':'pvp-bench-isolated','Labels':{'pvpworld.role':'linux-benchmark','pvpworld.run':self.token}}]
        self.assertEqual(ownership.owned(net,'network','pvp-bench-isolated',self.token,self.out,[]),'d'*64)
    def test_foreign_identity_and_mounts_refused(self):
        for change in [lambda r:r['Config']['Labels'].update({'pvpworld.run':'f'*32}),lambda r:r.update(Image='sha256:'+'f'*64),lambda r:r['Mounts'][0].update(Source='/srv/pvpworld/config'),lambda r:r['HostConfig'].update(Privileged=True)]:
            r=self.container(); change(r[0])
            with self.assertRaises(ValueError): self.check(r)
    def test_only_disposable_anonymous_db_volume_can_be_removed(self):
        r=self.container('pvp-bench-db');r[0]['Mounts']=[{'Type':'volume','Name':'e'*64,'Destination':'/var/lib/postgresql/data'}]
        self.assertEqual(self.check(r,'pvp-bench-db'),'c'*64)
        r[0]['Mounts'][0]['Name']='pvpworld_postgres'
        with self.assertRaises(ValueError):self.check(r,'pvp-bench-db')


if __name__=='__main__':unittest.main()
