import { defineComponent } from 'vue';
import type { DevProfile } from 'contracts';
import type { PropType, VNode } from 'vue';

/**
 * PROTOTYPE — "Signed in as": picks the profile the invite page acts as, a
 * stand-in for login. It only reports the pick; the page loads that
 * profile's roles and groups.
 */
export default defineComponent({
  name: 'ProfileSwitcher',
  props: {
    profiles: {
      type: Array as PropType<ReadonlyArray<DevProfile>>,
      required: true,
    },
    profileId: { type: String, required: true },
    onChange: {
      type: Function as PropType<(profileId: string) => void>,
      required: true,
    },
  },
  setup(props) {
    return (): VNode => (
      <label class="flex items-center gap-2 text-xs text-muted">
        Signed in as
        <select
          class="h-7 rounded-md border border-default bg-default px-2 text-xs text-default focus-visible:outline-2 focus-visible:outline-primary"
          data-testid="profile-switcher"
          onChange={(e: Event) =>
            props.onChange((e.target as HTMLSelectElement).value)
          }
        >
          {props.profiles.map((profile) => (
            <option
              key={profile.id}
              value={profile.id}
              selected={profile.id === props.profileId}
            >
              {`${profile.id} · ${profile.label}`}
            </option>
          ))}
        </select>
      </label>
    );
  },
});
