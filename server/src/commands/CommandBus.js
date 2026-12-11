// [Command 패턴] Invoker: 모든 명령을 같은 방식으로 실행한다.
// 실행에 필요한 공통 자원(uow, clock)을 넣어 주고, 실행 결과를 한 줄 로그로 남긴다.
export class CommandBus {
  constructor({ uow, clock = () => new Date(), logger = console }) {
    this.uow = uow;
    this.clock = clock;
    this.logger = logger;
  }

  async execute(command, { user }) {
    const started = Date.now();
    const context = { uow: this.uow, clock: this.clock, user };
    try {
      const result = await command.execute(context);
      this.#log('ok', command, user, started);
      return result;
    } catch (error) {
      this.#log(error.code || 'ERROR', command, user, started);
      throw error;
    }
  }

  #log(outcome, command, user, started) {
    this.logger.info?.(`[command] ${command.constructor.name} target=${command.targetId ?? '-'} user=${user?.uid ?? '-'} result=${outcome} ${Date.now() - started}ms`);
  }
}
