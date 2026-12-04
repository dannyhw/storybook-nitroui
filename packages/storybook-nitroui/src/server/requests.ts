/** Errors in a request to the HTTP API or a device tool that the caller can fix. */

/** A problem with the request, not the server: `route()` answers with `status` and the message. */
export class RequestError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
    this.name = 'RequestError'
  }
}
