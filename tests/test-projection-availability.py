"""Regression: returning skaters, missing boxes, and goalie starts."""
import importlib.util
from pathlib import Path
import pandas as pd
spec=importlib.util.spec_from_file_location('proj',Path(__file__).resolve().parents[1]/'scripts/build-gamecenter-projections.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
recent=[(set(),set())]*9+[({42,9},{9})]
assert m.participation(recent,42,'C')==(1.0,'retour au jeu')
assert m.participation(recent,9,'G')==(.1,'départs récents')
assert m.participation(recent,99,'D')==(0,'participation incertaine')
assert m.participation(recent+[({99},set())],42,'C')==(.2,'participation incertaine')
assert m.participation([],42,'C')[0] is None
# Missing/incomplete box data must not turn a healthy player into an absence.
rows=[dict(team_abbrev='COL',game_id=1,player_id=i,position='C',toi='18:00',starter=None) for i in range(1,19)]
rows += [dict(team_abbrev='COL',game_id=1,player_id=50,position=None,toi='60:00',starter=True)]
rows += [dict(team_abbrev='COL',game_id=2,player_id=99,position='C',toi='12:00',starter=None)]
schedule=pd.DataFrame({'game_id':[1,2],'at':[1,2]})
actual=m.availability(pd.DataFrame(rows),schedule,{1,2})
assert len(actual['COL'])==1
assert m.participation(actual['COL'],1,'C')[0]==1
print('Availability regression tests passed.')
