from fastapi.testclient import TestClient
from app import app

def test_position_grounded_explanation_without_engine_process():
    with TestClient(app) as client:
        response=client.post('/api/review/teaching?game=entrevista',json={'question':'Por qué','ply':9})
        assert response.status_code==200
        data=response.json()
        assert data['actual']['san']=='Ag5'
        assert data['actual']['origin']=='c1' and data['actual']['target']=='g5'
        assert data['best']['san']=='e4'
        assert 'centro' in data['alternative']
        assert 'desde blancas' in data['evaluation']
        assert 'peones' not in data['idea']

def test_teaching_rejects_a_move_without_evidence():
    with TestClient(app) as client:
        assert client.post('/api/review/teaching?game=entrevista',json={'question':'Explica','ply':0}).status_code==422

def test_followups_add_facts_then_offer_questions_without_repeating():
    import review_teaching
    with TestClient(app) as client:
        teaching=client.post('/api/review/teaching?game=entrevista',json={'question':'Por qué','ply':9}).json()
        shown=[teaching['idea'],teaching['alternative'],teaching['evaluation']]
        added=0
        for _ in range(6):
            response=client.post('/api/review/followup?game=entrevista',json={'question':'¿Qué alternativa era mejor?','ply':9,'ancestors':shown})
            assert response.status_code==200
            data=response.json()
            for text in data['paragraphs']:
                assert not review_teaching.repeats(text,shown)
            if not data['paragraphs']:
                assert data['followups']
                break
            added+=1;shown+=data['paragraphs']
        assert added>=1 and not data['paragraphs']

def test_ancestor_context_is_bounded():
    with TestClient(app) as client:
        assert client.post('/api/review/followup',json={'question':'Más','ply':9,'ancestors':['x'*4001]}).status_code==422

def test_side_analysis_does_not_pretend_missing_black_evidence_is_zero(monkeypatch):
    import app as server
    monkeypatch.setattr(server,'engine_path',lambda:None)
    monkeypatch.setattr(server,'_review_side_rows',{})
    with TestClient(app) as client:
        assert client.post('/api/review/side?game=entrevista&side=white',json={}).json()['complete']
        response=client.post('/api/review/side?game=entrevista&side=black',json={})
        assert response.status_code==503 and 'no se mostrarán cero errores' in response.json()['detail']

def test_side_analysis_covers_only_missing_moves_and_is_cached(monkeypatch):
    import app as server
    calls=[]
    class Engine:
        def __enter__(self): return self
        def __exit__(self,*args): pass
        def configure(self,options): pass
    def compare(engine,board,move):
        assert not board.turn
        calls.append(move.uci())
        score=dict(cp_white=0,mate_white=None,pv=[move.uci()],san=[board.san(move)],depth=1)
        return dict(move=move.uci(),san=board.san(move),best=score,played=score,loss_cp=0,kind='Sin caída importante',priority=0)
    monkeypatch.setattr(server,'_review_side_rows',{})
    monkeypatch.setattr(server,'engine_path',lambda:'fake-engine')
    monkeypatch.setattr(server.chess.engine.SimpleEngine,'popen_uci',lambda *a,**k:Engine())
    monkeypatch.setattr(server.review,'compare',compare)
    with TestClient(app) as client:
        result=client.post('/api/review/side?game=entrevista&side=black',json={}).json()
        assert result['complete'] and len(result['rows'])==54
        assert all(r['ply']%2==0 for r in result['rows'])
        assert len(calls)==54
        client.post('/api/review/side?game=entrevista&side=black',json={})
        assert len(calls)==54
