"""Public explanation sections are independent of the lab's internal stages."""
import pytest
from pydantic import ValidationError
from app import ReviewQuestion, Question


def test_review_allows_dynamic_section_indices():
    assert ReviewQuestion(question='Consulta', step=12).step == 12
    with pytest.raises(ValidationError):
        ReviewQuestion(question='Consulta', step=-1)


def test_laboratory_internal_stages_are_unchanged():
    with pytest.raises(ValidationError):
        Question(question='Consulta', step=4)
