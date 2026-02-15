import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import { Prisma } from "@prisma/client";

type ErrorResponseBody = {
  statusCode: number;
  error: string;
  message: string | string[];
  timestamp: string;
  path: string;
};

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<{
      status: (statusCode: number) => {
        json: (body: ErrorResponseBody) => void;
      };
    }>();
    const request = ctx.getRequest<{ url: string }>();

    const mapped = this.mapException(exception);
    const body: ErrorResponseBody = {
      ...mapped,
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    response.status(mapped.statusCode).json(body);
  }

  private mapException(exception: unknown): {
    statusCode: number;
    error: string;
    message: string | string[];
  } {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const message =
        typeof exceptionResponse === "object" && exceptionResponse !== null
          ? (exceptionResponse as { message?: string | string[] }).message ?? exception.message
          : exception.message;

      return {
        statusCode,
        error: HttpStatus[statusCode] ?? "HttpException",
        message,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === "P2002") {
        return {
          statusCode: HttpStatus.CONFLICT,
          error: "Conflict",
          message: "Unique constraint violation",
        };
      }

      return {
        statusCode: HttpStatus.BAD_REQUEST,
        error: "BadRequest",
        message: "Database request failed",
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: "InternalServerError",
      message: "Unexpected internal server error",
    };
  }
}
