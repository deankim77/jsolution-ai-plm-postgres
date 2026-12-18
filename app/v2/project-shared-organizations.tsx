"use client";
import "./project-shared-organizations.css";

type Props = {
  organizations: {id: string; name: string}[];
  selected: string[];
  onChange: (ids: string[]) => void;
};

export function ProjectSharedOrganizations({organizations, selected, onChange}: Props) {
  return <fieldset className="wv2-shared-orgs">
    <legend>공유 조직</legend>
    <div>
      {organizations.map(({id, name}) => (
        <label key={id}>
          <input type="checkbox" checked={selected.includes(id)}
            onChange={event => onChange(event.target.checked
              ? [...selected, id]
              : selected.filter(value => value !== id))}/>
          {name}
        </label>
      ))}
    </div>
  </fieldset>;
}
