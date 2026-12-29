interface Errors {
  [key: string]: string[];
}

export default class AppError extends Error {
  statusCode: number;
  status: string;
  isOperational: boolean = true;
  errors?: Errors;
  /**
   * A stable name for errors the public form page shows in the language of
   * the form: it picks its own text by this code, not by the message.
   */
  code?: string;
  /** Sent along with the error as it is: nothing private belongs here. */
  data?: unknown;

  constructor(
    message: string,
    statusCode: number,
    errors?: Errors,
    code?: string,
  ) {
    super(message);

    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.errors = errors;
    this.code = code;

    Error.captureStackTrace(this, this.constructor);
  }
}
