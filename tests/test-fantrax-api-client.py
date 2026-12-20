import os,sys,unittest
from pathlib import Path
from unittest.mock import patch,MagicMock
from urllib.parse import parse_qs,urlsplit
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from fantrax_api_client import read_json,CURRENT_LEAGUE

class TransportTests(unittest.TestCase):
    def test_current_key_in_body_not_url(self):
        with patch.dict(os.environ,{"FANTRAX_API_KEY":"test-secret"}),patch("urllib.request.build_opener") as opener:
            res=opener.return_value.open.return_value.__enter__.return_value
            res.read.return_value=b'{"ok":true}'
            self.assertEqual(read_json("https://www.fantrax.com/fxea/general/getLeagueInfo?leagueId="+CURRENT_LEAGUE),{"ok":True})
            req=opener.return_value.open.call_args.args[0]
            self.assertEqual(req.get_method(),"POST")
            self.assertNotIn("test-secret", req.full_url)
            self.assertEqual(parse_qs(req.data.decode())["apiKey"],["test-secret"])
    def test_old_league_never_receives_key(self):
        with patch.dict(os.environ,{"FANTRAX_API_KEY":"test-secret"}),patch("urllib.request.urlopen") as opener:
            opener.return_value.__enter__.return_value.read.return_value=b'{}'
            read_json("https://www.fantrax.com/fxea/general/getLeagueInfo?leagueId=old")
            req=opener.call_args.args[0]
            self.assertEqual(req.get_method(),"GET")
            self.assertIsNone(req.data)
    def test_no_key_legacy(self):
        with patch.dict(os.environ,{"FANTRAX_API_KEY":""}),patch("urllib.request.urlopen") as opener:
            opener.return_value.__enter__.return_value.read.return_value=b'{}'
            read_json("https://www.fantrax.com/fxea/general/getLeagueInfo?leagueId="+CURRENT_LEAGUE)
            self.assertEqual(opener.call_args.args[0].get_method(),"GET")
    def test_untrusted_host(self):
        with self.assertRaises(ValueError):
            read_json("https://other.example/fxea/general/getLeagueInfo?leagueId="+CURRENT_LEAGUE)
if __name__=="__main__":unittest.main()
