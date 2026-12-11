// 업무 규칙 위반을 HTTP 상태·오류 코드와 함께 표현하는 오류
export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const fail = (status, code, message) => new AppError(status, code, message);
