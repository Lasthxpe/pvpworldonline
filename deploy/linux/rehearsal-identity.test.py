#!/usr/bin/env python3
import copy
import importlib.util
import pathlib
import unittest
import sys

sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location("identity", pathlib.Path(__file__).with_name("rehearsal-identity.py"))
identity = importlib.util.module_from_spec(spec)
spec.loader.exec_module(identity)


class IdentityTest(unittest.TestCase):
    token = "a" * 32
    name = "pvp-rehearsal-" + token
    volume = name + "-postgres"
    image = "sha256:" + "b" * 64

    def sample(self):
        return [{"Id": "c" * 64, "Name": "/" + self.name, "Image": self.image,
                 "Config": {"Labels": {"pvpworld.role": "backup-rehearsal", "pvpworld.rehearsal": self.token}},
                 "HostConfig": {"NetworkMode": "none", "PortBindings": {}, "Privileged": False},
                 "Mounts": [{"Type": "volume", "Name": self.volume, "Destination": "/var/lib/postgresql/data", "RW": True}]}]

    def check(self, records, volume=None):
        return identity.validate("container", self.token, self.name, volume or self.volume, self.image, records)

    def test_valid(self):
        self.assertTrue(self.check(self.sample()))

    def test_ambiguities(self):
        mutations = [lambda r: r.update(Name="/pvpworld-db"),
                     lambda r: r.update(Image="sha256:" + "f" * 64),
                     lambda r: r["Config"]["Labels"].update({"pvpworld.rehearsal": "f" * 32}),
                     lambda r: r["HostConfig"].update(NetworkMode="bridge"),
                     lambda r: r["HostConfig"].update(PortBindings={"5432/tcp": [{}]}),
                     lambda r: r["HostConfig"].update(Privileged=True),
                     lambda r: r["HostConfig"].update(Binds=["/srv:/data"]),
                     lambda r: r["Mounts"][0].update(Name="pvpworld_postgres"),
                     lambda r: r["Mounts"][0].update(Type="bind"),
                     lambda r: r["Mounts"].append(copy.deepcopy(r["Mounts"][0]))]
        for change in mutations:
            with self.subTest(change=mutations.index(change)):
                sample = self.sample(); change(sample[0])
                self.assertFalse(self.check(sample))
        self.assertFalse(self.check(self.sample(), "pvpworld_postgres"))
        self.assertFalse(self.check([]))
        self.assertFalse(self.check(self.sample() * 2))

    def test_volume(self):
        v = [{"Name": self.volume, "Driver": "local", "Scope": "local", "Options": None,
              "Labels": self.sample()[0]["Config"]["Labels"]}]
        self.assertTrue(identity.validate("volume", self.token, self.name, self.volume, self.image, v))
        v[0]["Options"] = {"device": "/srv/production", "type": "none", "o": "bind"}
        self.assertFalse(identity.validate("volume", self.token, self.name, self.volume, self.image, v))

    def test_audit_helper(self):
        import os
        os.environ["PVP_REHEARSAL_AUDIT_SOURCE"] = "/srv/pvpworld/control/db-audit.mjs"
        os.environ["PVP_REHEARSAL_AUDIT_USER"] = "1000:1000"
        r = self.sample()
        r[0]["Name"] += "-audit"
        r[0]["Config"].update(Entrypoint=["node"], Cmd=["/ops/db-audit.mjs"], User="1000:1000")
        r[0]["Config"]["Labels"]["pvpworld.role"] = "backup-rehearsal-audit"
        r[0]["HostConfig"]["NetworkMode"] = "container:" + "c" * 64
        r[0]["Mounts"] = [{"Type": "bind", "Source": os.environ["PVP_REHEARSAL_AUDIT_SOURCE"], "Destination": "/ops/db-audit.mjs", "RW": False}]
        self.assertTrue(identity.validate("audit", self.token, self.name, "c" * 64, self.image, r))
        r[0]["Config"]["Cmd"] = ["server.js"]
        self.assertFalse(identity.validate("audit", self.token, self.name, "c" * 64, self.image, r))


if __name__ == "__main__":
    unittest.main()
