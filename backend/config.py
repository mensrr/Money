"""
Application configuration – loads from .env and exposes constants.
"""

import os
from dotenv import load_dotenv

load_dotenv()

API_SECRET_TOKEN: str = os.getenv("API_SECRET_TOKEN", "conviction-dashboard-secret-2024")
RISK_FREE_RATE: float = float(os.getenv("RISK_FREE_RATE", "0.053"))

POSITION_SIZING_METHOD: str = "fixed_fractional"
RISK_PER_TRADE: float = 0.02  # 2% of capital per trade

DATABASE_PATH: str = os.path.join(os.path.dirname(__file__), "conviction.db")
