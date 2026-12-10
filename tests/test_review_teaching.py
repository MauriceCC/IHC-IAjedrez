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
