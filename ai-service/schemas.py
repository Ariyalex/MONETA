from typing import Annotated, Optional

from pydantic import BaseModel, ConfigDict, Field

Finite = Annotated[float, Field(allow_inf_nan=False)]
NonNeg = Annotated[float, Field(ge=0, allow_inf_nan=False)]
Port = Annotated[float, Field(ge=0, le=65535, allow_inf_nan=False)]


class Flow(BaseModel):
    """One network flow (raw LUFlow columns, new schema)."""
    model_config = ConfigDict(extra="forbid")

    avg_ipt: Finite
    bytes_in: NonNeg
    bytes_out: NonNeg
    dest_port: Optional[Port] = None   # null for ICMP
    src_port: Optional[Port] = None    # null for ICMP
    duration: NonNeg
    entropy: Finite
    num_pkts_in: NonNeg
    num_pkts_out: NonNeg
    proto: Annotated[float, Field(ge=0, le=255)]
    total_entropy: Finite


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    flows: Annotated[list[Flow], Field(min_length=1, max_length=1000)]
    threshold: Optional[Finite] = Field(
        default=None, description="Override threshold; default = threshold from training"
    )


class Result(BaseModel):
    anomaly_score: float
    is_anomaly: bool


class PredictResponse(BaseModel):
    model_version: str
    threshold: float
    count: int
    results: list[Result]