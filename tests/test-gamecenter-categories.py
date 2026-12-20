import importlib.util
from pathlib import Path
import unittest
import tempfile
import json
import datetime as dt
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("sync",Path(__file__).resolve().parents[1]/"scripts/sync-current-period-production.py")
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
class TestCategories(unittest.TestCase):
    def test_known_missing_and_zero(self):
        box={"playerByGameStats":{"awayTeam":{"forwards":[{"playerId":1,"goals":2,"assists":0,"sog":4,"hits":1,"blockedShots":0}],"goalies":[{"playerId":2,"goalsAgainst":0,"saveShotsAgainst":"25/25","decision":"W"}]}}}
        stats=mod.game_categories(box,{"1":3})
        self.assertEqual(stats["1"]["G"],2)
        self.assertEqual(stats["1"]["A"],0)
        self.assertIsNone(stats["1"]["Tk"])
        self.assertEqual(stats["1"]["FOW"],3)
        self.assertEqual(stats["2"],{"W":1,"GA":0,"SV":25,"SHO":1})
        total={}
        mod.add_categories(total,stats["1"])
        mod.add_categories(total,{"G":1,"Tk":2})
        self.assertEqual(total["G"],3)
        self.assertIsNone(total["Tk"])
        self.assertAlmostEqual(mod.game_points(box,{"1":3})["1"],7.45)
    def test_daily_scores_are_cumulative_and_period_limited(self):
        today=dt.datetime.now(mod.TZ).date()
        start=today-dt.timedelta(days=2)
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder); (root/"data").mkdir()
            snap={"rosterPeriod":12,"scoringPeriod":12,
                  "periodDates":{"startDate":dt.datetime.combine(start,dt.time.min,mod.TZ).isoformat()},
                  "teams":[{"id":"a","name":"A","players":[{"id":"p","name":"Player","status":"ACTIVE","position":"C"}]},
                           {"id":"b","name":"B","players":[]}]}
            (root/"data/fantrax.json").write_text(json.dumps(snap))
            (root/"data/player-identity-map.json").write_text(json.dumps({"players":{"p":{"nhlId":1}}}))
            def fake_get(url):
                if "/score/" in url:
                    if url.endswith(today.isoformat()):
                        return {"games":[{"id":3,"gameState":"LIVE"}]}
                    return {"games":[{"id":1 if url.endswith(start.isoformat()) else 2,"gameState":"FINAL"}]}
                if url.endswith("/boxscore"):
                    return {"playerByGameStats":{"homeTeam":{"forwards":[{"playerId":1,"goals":1}]}}}
                return {"plays":[]}
            with patch.object(mod,"ROOT",root),patch.object(mod,"get",fake_get):
                mod.main()
            result=json.loads((root/"data/production/current-period.json").read_text())
            self.assertEqual([d["scores"] for d in result["dailyScores"]],[{"a":3,"b":0},{"a":6,"b":0},{"a":6,"b":0}])
            self.assertEqual(result["players"][0]["fpts"],6)
            self.assertEqual(result["gamesChecked"],2)
            self.assertEqual([d["date"] for d in result["dailyScores"]],[start.isoformat(),(start+dt.timedelta(days=1)).isoformat(),today.isoformat()])
if __name__=="__main__":unittest.main()
