import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
spec = importlib.util.spec_from_file_location("collector", Path(__file__).resolve().parents[1] / "scripts/collect-gamecenter.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
class CollectorTests(unittest.TestCase):
    def test_append_and_archive_isolation(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "data").mkdir()
            s = {"leagueId":mod.LEAGUE,"season":mod.SEASON,"scoringPeriod":12,
                 "updatedAt":"2026-12-20T15:00:00+00:00",
                 "teams":[{"id":str(i)} for i in range(16)],
                 "matchups":[{"away":{"teamId":str(i),"score":0},"home":{"teamId":str(i+8),"score":1}} for i in range(8)]}
            p=root/"data/fantrax.json"
            p.write_text(json.dumps(s))
            archive=root/"data/archive.json"
            archive.write_text("unchanged")
            self.assertTrue(mod.collect(root))
            self.assertFalse(mod.collect(root))
            s["updatedAt"]="2026-12-20T15:15:00+00:00"
            p.write_text(json.dumps(s))
            self.assertTrue(mod.collect(root))
            data=json.loads((root/"data/gamecenter/2026-27/period-12.json").read_text())
            self.assertEqual(len(data["samples"]),2)
            self.assertEqual(archive.read_text(),"unchanged")
            s["season"]=2025
            p.write_text(json.dumps(s))
            self.assertFalse(mod.collect(root))
            s["season"]=2026
            s["matchups"][0]["away"]["score"]=None
            with self.assertRaises(ValueError): mod.prepare(s)
if __name__ == "__main__": unittest.main()
