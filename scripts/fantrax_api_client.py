"""Fantrax server-side API transport. Never put the credential in URLs or logs."""
import json
import os
import urllib.parse
import urllib.request

CURRENT_LEAGUE = "32q8rjpomo2tig1z"
METHODS = {"getLeagueInfo", "getTeamRosters", "getStandings", "getMatchupScores", "getDraftPicks", "getDraftResults", "getPlayerIds"}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def read_json(url, timeout=45):
    parts = urllib.parse.urlsplit(url)
    prefix = "/fxea/general/"
    if parts.scheme != "https" or parts.netloc != "www.fantrax.com" or not parts.path.startswith(prefix):
        raise ValueError("Unexpected Fantrax API destination")
    method = parts.path[len(prefix):]
    if method not in METHODS:
        raise ValueError("Unsupported Fantrax API method")
    params = dict(urllib.parse.parse_qsl(parts.query, keep_blank_values=True))
    if "apiKey" in params:
        raise ValueError("API credentials must not be in the URL")
    key = os.environ.get("FANTRAX_API_KEY", "").strip()
    headers = {"User-Agent": "BHL-Sync/1.0", "Accept": "application/json"}
    # A single-league credential must never be sent for archived leagues.
    authorized = params.get("leagueId") == CURRENT_LEAGUE or (method == "getPlayerIds" and params.get("sport") == "NHL" and "leagueId" not in params)
    if key and authorized:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        request = urllib.request.Request(url, data=urllib.parse.urlencode({**params, "apiKey":key}).encode(), headers=headers, method="POST")
        try:
            with urllib.request.build_opener(NoRedirect()).open(request, timeout=timeout) as response:
                return json.load(response)
        except Exception:
            raise RuntimeError("Fantrax authenticated request failed: " + method) from None
    # Preserve legacy behaviour when no key is configured or another league is requested.
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout) as response:
        return json.load(response)
