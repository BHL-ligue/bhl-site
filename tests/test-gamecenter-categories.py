import importlib.util
from pathlib import Path
import unittest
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
if __name__=="__main__":unittest.main()
