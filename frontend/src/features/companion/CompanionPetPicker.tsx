import { COMPANION_PETS, SPRITE_CELL_HEIGHT, SPRITE_CELL_WIDTH, type CompanionPetId } from "./lib/sprite";

const PREVIEW_WIDTH = 76;
const PREVIEW_HEIGHT = Math.round(PREVIEW_WIDTH * SPRITE_CELL_HEIGHT / SPRITE_CELL_WIDTH);

export function CompanionPetPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: CompanionPetId;
  onChange: (petId: CompanionPetId) => void;
  disabled?: boolean;
}) {
  return <fieldset className="settings-pet-picker" disabled={disabled}>
    <legend>选择桌宠形象</legend>
    <div className="settings-pet-grid">
      {COMPANION_PETS.map((pet) => <label
        key={pet.id}
        className={"settings-pet-option" + (value === pet.id ? " is-selected" : "")}
        title={pet.description}
      >
        <input
          type="radio"
          name="companion_pet_id"
          value={pet.id}
          aria-label={pet.displayName}
          checked={value === pet.id}
          onChange={() => onChange(pet.id)}
        />
        <span
          className="settings-pet-preview"
          aria-hidden="true"
          style={{
            backgroundImage: `url(${pet.thumbnailUrl})`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `${PREVIEW_WIDTH}px ${PREVIEW_HEIGHT}px`,
            backgroundPosition: "0px 0px",
            width: PREVIEW_WIDTH,
            height: PREVIEW_HEIGHT,
          }}
        />
        <strong>{pet.displayName}</strong>
      </label>)}
    </div>
  </fieldset>;
}
