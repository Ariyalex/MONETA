// error khusus dari komunikasi prometheus
export class PrometheusClientError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PrometheusClientError";
  }
}
