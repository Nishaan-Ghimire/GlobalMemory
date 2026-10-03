/**
 * Transport-independent error types.
 *
 * Services throw these; UI and HTTP layers map them to their own status codes
 * and messages. Services never import `next/server` or React.
 */

export class NotFoundError extends Error {
  readonly resource: string;

  constructor(resource: string) {
    super(`${resource} not found`);
    this.name = "NotFoundError";
    this.resource = resource;
  }
}

export class ForbiddenError extends Error {
  constructor(message = "You do not have access to this resource") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class ValidationError extends Error {
  readonly issues: string[];

  constructor(message: string, issues: string[] = []) {
    super(message);
    this.name = "ValidationError";
    this.issues = issues;
  }
}

export class ConflictError extends Error {
  constructor() {
    super("This memory has changed. Reload it before saving your changes.");
    this.name = "ConflictError";
  }
}
