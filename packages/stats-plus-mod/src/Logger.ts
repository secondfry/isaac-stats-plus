import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { jsonSerializer } from "~/jsonSerializer";
import { tryCatch } from "~/util/functional/tryCatch";

export enum LogLevel {
  Debug = 0,
  Info = 1,
  Warn = 2,
  Error = 3,
}

export class Logger {
  public static readonly AVAILABLE_LOG_LEVELS: LogLevel[] = [
    LogLevel.Debug,
    LogLevel.Info,
    LogLevel.Warn,
    LogLevel.Error,
  ];

  // Set this to `true` to enable logging to the in-game console (~).
  private static readonly LOG_TO_CONSOLE_DEVELOPMENT_FLAG = false;

  private static readonly LOG_MESSAGE_PREFIX = "Stats+";

  /** Until a config is loaded, everything is written. */
  private static minimumLevel = LogLevel.Debug;

  public static for(nameSpace: string): Logger {
    return new Logger(nameSpace);
  }

  /** Called by the config owner whenever the loaded config changes. */
  public static setMinimumLevel(level: LogLevel): void {
    Logger.minimumLevel = level;
  }

  private constructor(private readonly nameSpace: string) {}

  public debug(message: string, context?: Record<keyof never, unknown>): void {
    this.log(LogLevel.Debug, "DEBUG", message, context);
  }

  public info(message: string, context?: Record<keyof never, unknown>): void {
    this.log(LogLevel.Info, "INFO", message, context);
  }

  public warn(message: string, context?: Record<keyof never, unknown>): void {
    this.log(LogLevel.Warn, "WARN", message, context);
  }

  public error(errorMessage: string, relatedError?: unknown, context?: Record<keyof never, unknown>): void {
    const message = (relatedError === undefined)
      ? errorMessage
      : new ErrorWithContext(errorMessage, context ?? {}, relatedError).getFullMessage(jsonSerializer);

    this.log(LogLevel.Error, "ERROR", message);
  }

  private log(level: LogLevel, levelName: string, message: string, context?: object): void {
    if (Logger.minimumLevel > level) {
      return;
    }

    const fullMessage = this.getFullMessage(levelName, message, context);
    Isaac.DebugString(fullMessage);

    if (Logger.LOG_TO_CONSOLE_DEVELOPMENT_FLAG) {
      // eslint-disable-next-line no-console
      console.log(fullMessage);
    }
  }

  private getFullMessage(levelName: string, baseMessage: string, context?: object): string {
    const messageWithoutContext = `(${levelName}) [${Logger.LOG_MESSAGE_PREFIX}@${this.nameSpace}] ${baseMessage}`;
    if (context === undefined) {
      return messageWithoutContext;
    }

    const encodedContext = tryCatch(
      () => jsonSerializer.encode(context),
      () => "(context encode error)",
    );

    return `${messageWithoutContext} | ${encodedContext}`;
  }
}
