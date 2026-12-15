import { format } from "date-fns/fp";
import { Map } from "immutable";
import React, { Fragment } from "react";
import "./stylesheet.css";
import TimestampEditor from "./TimestampEditor";
import type {
  PopupType,
  OrgTimestampRecord,
  OrgTimestampPartRecord,
} from "../../../../Types";

const TIMESTAMPTITLES: Record<PopupType, string> = {
  "timestamp-editor": "Edit timestamp",
  "scheduled-editor": "Edit scheduled timestamp",
  "deadline-editor": "Edit deadline",
};

interface TimestampEditorModalProps {
  onChange: (timestamp: OrgTimestampRecord) => OrgTimestampRecord;
  timestamp: OrgTimestampRecord;
  headerId: number;
  timestampId: number;
  popupType: PopupType;
  onClose: () => void;
  singleTimestampOnly: boolean;
  planningItemIndex: number;
}
const TimestampEditorModal = ({
  onChange,
  timestamp,
  headerId,
  timestampId,
  popupType,
  onClose,
  singleTimestampOnly,
  planningItemIndex,
}: TimestampEditorModalProps) => {
  const handleChange = (key: keyof OrgTimestampRecord) => {
    return (newTimestamp: OrgTimestampPartRecord) =>
      onChange(timestamp.set(key, newTimestamp));
  };

  const handleAddEndTimestamp = () => {
    const [year, month, day, dayName] = format(
      "yyyy MM dd eee",
      new Date(),
    ).split(" ");
    onChange(
      timestamp.set(
        "secondTimestamp",
        Map({
          year,
          month,
          day,
          dayName,
          isActive: timestamp.getIn(["firstTimestamp", "isActive"]),
        }),
      ),
    );
  };
  const handleRemoveEndTimestamp = () => {
    onChange(timestamp.set("secondTimestamp", null));
  };
  return (
    <>
      <h2 className="timestamp-editor__title">{TIMESTAMPTITLES[popupType]}</h2>

      <TimestampEditor
        headerId={headerId}
        timestamp={timestamp && timestamp.get("firstTimestamp")}
        timestampId={timestampId}
        planningItemIndex={planningItemIndex}
        onClose={onClose}
        onChange={handleChange("firstTimestamp")}
      />

      {!singleTimestampOnly &&
        (!!timestamp.get("secondTimestamp") ? (
          <Fragment>
            <div className="timestamp-editor__separator">
              <div className="timestamp-editor__separator__margin-line" />
              to
              <div className="timestamp-editor__separator__margin-line" />
            </div>

            <TimestampEditor
              headerId={headerId}
              timestamp={timestamp.get("secondTimestamp")}
              timestampId={timestampId}
              onChange={handleChange("secondTimestamp")}
            />

            <div className="timestamp-editor__button-container">
              <button
                className="btn timestamp-editor__add-new-button"
                onClick={handleRemoveEndTimestamp}
              >
                Remove end timestamp
              </button>
            </div>
          </Fragment>
        ) : (
          <div className="timestamp-editor__button-container">
            <button
              className="btn timestamp-editor__add-new-button"
              onClick={handleAddEndTimestamp}
            >
              Add end timestamp
            </button>
          </div>
        ))}

      <br />
    </>
  );
};
export default TimestampEditorModal;
