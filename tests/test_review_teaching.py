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

def test_e4_causal_explanation_removes_defender_before_pawn_fork():
    with TestClient(app) as client:
        data=client.post('/api/review/teaching?game=entrevista',json={'question':'Por qué','ply':31}).json()
        assert all(text in data['idea'] for text in ['Txc3','caballo de c3','Cxe4','ataque doble','alfil de d3','caballo de f3'])
        assert 'dxe4 no es una captura legal inmediata' in data['alternative']
        for text in (data['idea'],data['alternative']):
            assert 'lleva tu' not in text and 'Compara ese recurso' not in text and 'ocupa e4' not in text
        assert data['evidence']['played']['net_white_delta']==-1
        assert data['evidence']['alternative']['net_white_delta']==0
        assert data['evidence']['defender_removal']['recapture_san']=='Cxe4'

def test_te2_does_not_claim_a_queen_is_forced_lost_at_truncated_pv():
    with TestClient(app) as client:
        data=client.post('/api/review/teaching?game=entrevista',json={'question':'Por qué','ply':41}).json()
        assert data['same'] and 'no se considera un error' in data['idea']
        assert 'proteger' in data['idea'] and 'lleva tu' not in data['idea']
        assert 'Txc2' in data['evidence']['played']['recaptures_at_cutoff']
        assert 'provisional' in data['material_summary']

def test_line_evidence_en_passant_promotion_and_illegal_line():
    import chess, chess_evidence, pytest
    ep=chess.Board('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1')
    result=chess_evidence.line_evidence(ep,['e5d6'])
    assert result['events'][0]['captured']['square']=='d5'
    assert result['material_delta']=={'white':0,'black':-1}
    promotion=chess.Board('4k3/P7/8/8/8/8/8/7K w - - 0 1')
    assert chess_evidence.line_evidence(promotion,['a7a8q'])['material_delta']['white']==8
    with pytest.raises(ValueError):chess_evidence.line_evidence(ep,['e5e8'])

def test_real_reply_is_not_conflated_with_engine_reply():
    with TestClient(app) as client:
        data=client.post('/api/review/teaching?game=entrevista',json={'question':'Por qué','ply':31}).json()
        assert data['actual_reply']['uci']=='d5e4' and data['actual_reply']['san']=='dxe4'
        assert data['reply']['san']=='Txc3' and data['actual_reply']['differs_from_engine']
        assert 'En la partida tu rival jugó dxe4' in data['reply_comparison']
        assert 'ataque doble' in data['reply_comparison'] and 'Cxe4' in data['reply_comparison']
        same=client.post('/api/review/teaching?game=entrevista',json={'question':'Por qué','ply':89}).json()
        assert not same['actual_reply']['differs_from_engine']
        assert 'también jugó Cxc7' in same['reply_comparison']

def test_optional_llm_receives_material_threats_and_pgn_context(monkeypatch):
    import app as server,interview
    captured={}
    monkeypatch.setenv('OLLAMA_MODEL','test-model')
    monkeypatch.setattr(server,'evaluate',lambda moves:{'candidates':[],'engine':'test'})
    class Response:
        def raise_for_status(self):pass
        def json(self):return {'message':{'content':'Respuesta de prueba'}}
    def post(url,**kwargs):captured.update(kwargs['json']);return Response()
    monkeypatch.setattr(server.httpx,'post',post)
    with TestClient(app) as client:
        result=client.post('/api/chat',json={'question':'Por qué','study':'entrevista','consulted_ply':31,'moves':interview.load_game()['moves'][:30]})
        assert result.status_code==200
        context=result.json()['evidence']['review_context']
        assert context['actual_reply']['san']=='dxe4' and context['reply']['san']=='Txc3'
        assert context['evidence']['played']['material_delta']
        assert context['evidence']['played']['endpoint_attacked']
        prompt=captured['messages'][0]['content']
        assert 'No describas el movimiento literal' in prompt and 'review_context' in prompt
        assert client.post('/api/chat',json={'question':'Por qué','study':'entrevista','consulted_ply':31,'moves':[]}).status_code==422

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
