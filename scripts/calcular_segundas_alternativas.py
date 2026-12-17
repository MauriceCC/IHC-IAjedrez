"""Calcula con Stockfish (MultiPV 2) la segunda alternativa de los errores del lienzo.

El informe guardado (data/history/entrevista.json) solo conserva la mejor jugada de cada
posición. Este script se ejecuta una vez y guarda la segunda candidata en
data/history/entrevista_multipv.json, que lee scripts/generar_lienzo_datos.py.

    .venv\\Scripts\\python.exe scripts\\calcular_segundas_alternativas.py
"""
import io
import json
from datetime import date
from pathlib import Path

import chess
import chess.engine
import chess.pgn

ROOT = Path(__file__).resolve().parent.parent
PGN = ROOT / "static/partida-entrevista.pgn"
OUT = ROOT / "data/history/entrevista_multipv.json"
PLIES = [31, 51, 65]  # 16.e4, 26.De3, 33.Dd3 (la jugada de blancas analizada)
DEPTH = 19


def main():
    exe = next((ROOT / "engines").rglob("stockfish*.exe"))
    game = chess.pgn.read_game(io.StringIO(PGN.read_text(encoding="utf-8")))
    moves = list(game.mainline_moves())
    engine = chess.engine.SimpleEngine.popen_uci(str(exe.resolve()))
    out = {"engine": engine.id.get("name"), "depth": DEPTH, "date": date.today().isoformat(), "positions": {}}
    try:
        for ply in PLIES:
            board = game.board()
            for m in moves[:ply - 1]:
                board.push(m)
            infos = engine.analyse(board, chess.engine.Limit(depth=DEPTH), multipv=2)
            out["positions"][str(ply)] = [
                {"cp_white": i["score"].white().score(mate_score=100000), "pv": [m.uci() for m in i["pv"][:10]],
                 "san": board.variation_san(i["pv"][:10])} for i in infos]
    finally:
        engine.quit()
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("OK", OUT)


if __name__ == "__main__":
    main()
