"""Safe default logging configuration."""

import logging


def configure_logging() -> None:
    """Configure application logging without including configuration secrets."""
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
