export type PrometheusResultType = "vector" | "matrix" | "scalar" | "string";

export type prometheusTimestamp = Date | number | string;

// pasangan timetamp dan nilai metriks dari prometheus
export type PrometheusSamplePair = [number, string];

// satu time series dari range query
export interface PrometheusVectorSample {
  metric: Record<string, string>;
  value: PrometheusSamplePair;
}

export interface PrometheusMatrixSample {
  metric: Record<string, string>;
  values: PrometheusSamplePair[];
}

// bentuk data hasil query prometheus
export interface PrometheusQueryData<TResult = unknown> {
  resultType: PrometheusResultType;
  result: TResult;
}

// response sukses dari prometheus
export interface PrometheusApiResult<TData> {
  data: TData;
  warnings?: string[];
  infos?: string[];
}

// parameter untuk range query
export interface PrometheusRangeQueryOptions {
  start: prometheusTimestamp;
  end: prometheusTimestamp;
  step: string;
}
