"""Genera static/lienzo-data.js para el rediseño en lienzo (partida de Timmy-t).

Usa el PGN real y el informe de Stockfish ya guardado en data/history/entrevista.json:
no calcula nada nuevo con el motor. Ejecutar con el entorno del proyecto:

    .venv\\Scripts\\python.exe scripts\\generar_lienzo_datos.py
"""
import io
import json
from pathlib import Path

import chess
import chess.pgn

ROOT = Path(__file__).resolve().parent.parent
PGN = ROOT / "static/partida-entrevista.pgn"
REPORT = ROOT / "data/history/entrevista.json"
OUT = ROOT / "static/lienzo-data.js"
MULTIPV = ROOT / "data/history/entrevista_multipv.json"  # scripts/calcular_segundas_alternativas.py
OTHER_PLIES = [31, 51, 65]  # 16.e4, 26.De3, 33.Dd3

ES = str.maketrans({"N": "C", "B": "A", "R": "T", "Q": "D", "K": "R"})


def es(san):
    return san.translate(ES)


def pieces(board):
    return {chess.square_name(sq): p.symbol() for sq, p in board.piece_map().items()}


def step(board, move):
    san = board.san(move)
    board.push(move)
    return {"san": es(san), "uci": move.uci(), "pieces": pieces(board), "check": board.is_check(), "turn": "w" if board.turn else "b"}


def line(start, ucis):
    board = start.copy()
    out = [{"san": None, "uci": None, "pieces": pieces(board), "check": board.is_check(), "turn": "w" if board.turn else "b"}]
    for u in ucis:
        out.append(step(board, chess.Move.from_uci(u)))
    return out


def main():
    game = chess.pgn.read_game(io.StringIO(PGN.read_text(encoding="utf-8")))
    report = json.loads(REPORT.read_text(encoding="utf-8"))["report"]
    rows = {r["ply"]: r for r in report["rows"]}
    board = game.board()
    plies = [{"ply": 0, "san": None, "uci": None, "pieces": pieces(board), "check": False, "turn": "w"}]
    positions = {0: board.copy()}
    for i, move in enumerate(game.mainline_moves(), start=1):
        entry = step(board, move)
        entry["ply"] = i
        row = rows.get(i)
        if row:
            entry["eval"] = row["played"]["cp_white"]
            entry["loss"] = row["loss_cp"]
            entry["grade"] = row["grade"]
        plies.append(entry)
        positions[i] = board.copy()

    before = positions[88]  # posición tras 44...Rf5, antes de 45.Cc7
    alts = {a["san"]: a for a in report["alternatives"]}
    best = alts["Ng7+"]["played"]
    safe = alts["Nc5"]["played"]
    data = {
        "white": game.headers["White"], "black": game.headers["Black"],
        "whiteElo": game.headers.get("WhiteElo"), "blackElo": game.headers.get("BlackElo"),
        "result": game.headers["Result"], "site": game.headers.get("Site"),
        "engine": report.get("engine"), "depth": rows[89]["played"]["depth"],
        "plies": plies,
        "alternatives": [
            {"id": "alt1", "eval": best["cp_white"], "line": line(before, best["pv"][:8])},
            {"id": "alt2", "eval": safe["cp_white"], "line": line(before, safe["pv"][:8])},
        ],
        "blunder": {"eval": rows[89]["played"]["cp_white"], "line": line(before, rows[89]["played"]["pv"][:4])},
    }
    # Otros errores (consultas «¿Qué otros errores cometí?»): castigo y dos alternativas.
    multipv = json.loads(MULTIPV.read_text(encoding="utf-8"))
    others = []
    for ply in OTHER_PLIES:
        row, start = rows[ply], positions[ply - 1]
        second = next(c for c in multipv["positions"][str(ply)] if c["pv"][0] != row["best"]["pv"][0])
        others.append({
            "ply": ply, "loss": row["loss_cp"], "kind": row["kind"],
            "played": {"eval": row["played"]["cp_white"], "line": line(start, row["played"]["pv"][:6])},
            "alternatives": [
                {"eval": row["best"]["cp_white"], "line": line(start, row["best"]["pv"][:6])},
                {"eval": second["cp_white"], "line": line(start, second["pv"][:6])},
            ],
        })
    data["others"] = others
    data["multipv"] = {"engine": multipv["engine"], "depth": multipv["depth"], "date": multipv["date"]}
    OUT.write_text("// Generado por scripts/generar_lienzo_datos.py; no editar a mano.\n"
                   "window.LIENZO_DATA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
                   encoding="utf-8")
    print("OK", OUT, len(plies) - 1, "jugadas")


if __name__ == "__main__":
    main()
