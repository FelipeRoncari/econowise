"""Testes rodam numa pasta de dados temporária, criada a partir de modelos/. Nunca tocam nos dados da pessoa."""

import os
import sys
import tempfile
from pathlib import Path

os.environ["ECONOWISE_DADOS"] = tempfile.mkdtemp(prefix="econowise-teste-")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import iniciar  # noqa: E402

iniciar.iniciar()
