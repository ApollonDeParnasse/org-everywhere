import { type ReadonlyNonEmptyArray } from "fp-ts/ReadonlyNonEmptyArray";
import { map } from "lodash/fp";
import type {
  TimestampUnit,
  OrgCheckboxState,
  RepeaterType,
  DelayType,
  RepeaterUnit,
  DelayUnit,
} from "../Types";

export const HOURSINAYEAR: number = 8760;
export const DAYSINAYEAR: number = 365;
export const WEEKSINAYEAR: number = 52;
export const MONTHSINAYEAR: number = 12;
export const HOURSINADAY: number = 24;

export const TIMESTAMPUNITS: Array<TimestampUnit> = ["h", "d", "w", "m", "y"];
export const WITHOUTSTARTTIMETIMESTAMPUNITS: Array<TimestampUnit> = [
  "d",
  "w",
  "m",
  "y",
];
export const REPEATERUNITS: Array<RepeaterUnit> = TIMESTAMPUNITS;
export const DELAYUNITS: Array<DelayUnit> = TIMESTAMPUNITS;
export const WITHOUTSTARTIMEREPEATERUNITS: Array<RepeaterUnit> =
  WITHOUTSTARTTIMETIMESTAMPUNITS;
export const WITHOUTSTARTIMEDELAYUNITS: Array<DelayUnit> =
  WITHOUTSTARTTIMETIMESTAMPUNITS;

export const TIMESTAMPUNITSSET: Set<string> = new Set(TIMESTAMPUNITS);
export const DAYNAMES: Array<string> = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const DAYABBREVS = map((x: string) => x.slice(0, 3))(DAYNAMES);
export const ORGCHECKBOXSTATEMAPPING: Record<string, OrgCheckboxState> = {
  " ": "unchecked",
  X: "checked",
  "-": "partial",
};

export const REPEATERTYPES: Array<RepeaterType> = ["+", "++", ".+"];

export const REPEATERTYPESSET: Set<string> = new Set(REPEATERTYPES);

export const DELAYTYPES: Array<DelayType> = ["-", "--"];
export const DELAYTYPESSET: Set<string> = new Set(DELAYTYPES);

export const ORGTIMESTAMPDATEKEYNAMES: ReadonlyNonEmptyArray<OrgTimestampPartKey> =
  ["year", "month", "day", "dayName", "startHour", "startMinute"];
