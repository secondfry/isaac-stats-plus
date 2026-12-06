import { MetricChange } from "~/metric/MetricChange";
import { Time } from "~/metric/Time";

interface MetricValueOptions<TValue> {
  initial: TValue;
  computeChange(prev: TValue, next: TValue): MetricChange<TValue>;
  formatValue(value: TValue): string | undefined;
}

/** A displayed value plus its last change; changes within 4 s accumulate from one base (spec 3.7). */
export class MetricValue<TValue> {
  private baseValue: TValue;
  private value: TValue;
  private formattedValue: string | undefined;
  private change: MetricChange<TValue> = MetricChange.empty(Time.never());
  private changeStartTime = Time.never();

  public constructor(private readonly options: MetricValueOptions<TValue>) {
    this.baseValue = options.initial;
    this.value = options.initial;
    this.formattedValue = options.formatValue(options.initial);
  }

  public getValue(): TValue {
    return this.value;
  }

  public getChangeAt(time: Time): MetricChange<TValue> | undefined {
    return this.change.isAccumulating(time) ? this.change : undefined;
  }

  public getChange(): MetricChange<TValue> {
    return this.change;
  }

  public getChangeStartTime(): Time {
    return this.changeStartTime;
  }

  public getFormattedValue(): string | undefined {
    return this.formattedValue;
  }

  public setValue(value: TValue, currentTime: Time, silent: boolean = false): void {
    const formattedValue = this.options.formatValue(value);
    // Oddity 4: an unchanged text keeps the old number too.
    if (this.formattedValue === formattedValue) {
      return;
    }

    this.formattedValue = formattedValue;

    if (!this.change.isAccumulating(currentTime)) {
      this.baseValue = this.value;
      this.changeStartTime = currentTime;
    }

    if (!silent) {
      this.change = this.options.computeChange(this.baseValue, value);
    }

    this.value = value;

    if (!this.change.isAccumulating(currentTime)) {
      this.baseValue = value;
    }
  }
}
