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
