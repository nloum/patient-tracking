import { ClinicalZone } from './patient-display';
import { type FormEvent, useContext, useEffect, useRef, useState } from 'react';
import {
  type BloodType,
  type PatientResponse,
  type PatientWrite,
  createPatient,
  updatePatient,
} from './api/generated';

type FieldName =
  'given_names' | 'family_name' | 'birth_date' | 'last_visit' | 'email';
type FieldErrors = Partial<Record<FieldName, string>>;

const bloodTypes = {
  'A+': true,
  'A-': true,
  'B+': true,
  'B-': true,
  'AB+': true,
  'AB-': true,
  'O+': true,
  'O-': true,
} satisfies Record<BloodType, true>;

function isBloodType(value: string): value is BloodType {
  return Object.hasOwn(bloodTypes, value);
}

function readPatientForm(
  form: HTMLFormElement,
  today: string,
  patient?: PatientResponse,
) {
  const fields = new FormData(form);
  const read = (name: string) => {
    const value = String(fields.get(name) ?? '');
    const input = form.elements.namedItem(name);
    if (
      patient &&
      input instanceof HTMLInputElement &&
      value === input.defaultValue.replace(/[\r\n]/g, '')
    )
      return input.defaultValue;
    return value.trim();
  };
  const lines = (name: 'allergies' | 'conditions') => {
    const original = patient?.[name];
    if (
      original &&
      fields.get(name) === original.join('\n').replace(/\r\n?/g, '\n')
    )
      return original;
    return read(name)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  };

  const givenNames = read('given_names');
  const familyName = read('family_name');
  const birthDate = read('birth_date');
  const lastVisit = read('last_visit');
  const email = read('email');
  const phone = read('phone');
  const bloodType = read('blood_type');
  const birthInput = form.elements.namedItem('birth_date') as HTMLInputElement;
  const emailInput = form.elements.namedItem('email') as HTMLInputElement;
  const visitInput = form.elements.namedItem('last_visit') as HTMLInputElement;
  const errors: FieldErrors = {};

  if (!givenNames && !familyName) {
    errors.given_names = 'Enter given names or a family name.';
  }
  if (!birthDate) {
    errors.birth_date = 'Enter a valid date of birth.';
  } else if (birthInput.validity.rangeOverflow || birthDate > today) {
    errors.birth_date = 'Date of birth cannot be in the future.';
  }
  if (visitInput.validity.badInput) {
    errors.last_visit = 'Enter a valid last visit date or leave it blank.';
  } else if (visitInput.validity.rangeOverflow || lastVisit > today) {
    errors.last_visit = 'Last visit cannot be in the future.';
  } else if (lastVisit && birthDate && lastVisit < birthDate) {
    errors.last_visit = 'Last visit cannot be before the patient’s birth date.';
  }
  if (emailInput.validity.typeMismatch) {
    errors.email = 'Enter an email address like name@example.com.';
  }

  const address = {
    line1: read('line1') || null,
    line2: read('line2') || null,
    city: read('city') || null,
    region: read('region') || null,
    postal_code: read('postal_code') || null,
    country: read('country') || null,
  };
  const body: PatientWrite = {
    given_names: givenNames,
    family_name: familyName,
    birth_date: birthDate,
    last_visit: lastVisit || null,
    status: read('status'),
    blood_type: isBloodType(bloodType) ? bloodType : null,
    allergies: lines('allergies'),
    conditions: lines('conditions'),
    contact_info:
      email || phone ? { email: email || null, phone: phone || null } : null,
    address: Object.values(address).some(Boolean) ? address : null,
  };
  return { body, errors };
}

type PatientFormProps = {
  patient?: PatientResponse;
  onDismiss: () => void;
  onSaved: (patient: PatientResponse) => void;
};

export function PatientForm({ patient, onDismiss, onSaved }: PatientFormProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: useContext(ClinicalZone),
  }).format(new Date());

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onDismiss();
  }

  function errorAttributes(field: FieldName) {
    return {
      'aria-invalid': errors[field] ? true : undefined,
      'aria-describedby': errors[field] ? `patient-${field}-error` : undefined,
    };
  }

  function errorMessage(field: FieldName) {
    return (
      errors[field] && (
        <span className="field-error" id={`patient-${field}-error`}>
          {errors[field]}
        </span>
      )
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const form = event.currentTarget;
    const { body, errors: validationErrors } = readPatientForm(
      form,
      today,
      patient,
    );
    setErrors(validationErrors);
    setSaveError('');
    const firstInvalid = Object.keys(validationErrors)[0];
    if (firstInvalid) {
      const input = form.elements.namedItem(firstInvalid);
      if (input instanceof HTMLElement) input.focus();
      return;
    }

    setSaving(true);
    const networkError = patient
      ? 'Could not reach the server. Check your connection and try saving again.'
      : 'Could not confirm that the patient was added. Check the patient list before retrying.';
    try {
      const result = patient
        ? await updatePatient({ path: { id: patient.id }, body })
        : await createPatient({ body });
      if (result.data) {
        dialog.current?.close();
        onSaved(result.data);
      } else if (!result.response) {
        setSaveError(networkError);
      } else if (result.response.status === 404 && patient) {
        setSaveError(
          'This patient is no longer available. Close the form and return to the patient list.',
        );
      } else if (result.response.status === 422) {
        const fieldErrors: FieldErrors = {};
        if (Array.isArray(result.error)) {
          for (const issue of result.error) {
            const field = issue.loc.at(-1);
            if (
              field === 'given_names' ||
              field === 'family_name' ||
              field === 'birth_date' ||
              field === 'last_visit' ||
              field === 'email'
            ) {
              fieldErrors[field] = issue.msg;
            }
          }
        }
        setErrors(fieldErrors);
        setSaveError(
          Object.keys(fieldErrors).length
            ? 'Review the highlighted fields and try again.'
            : 'The server rejected these details. Review the fields and try again.',
        );
      } else {
        setSaveError('Could not save the patient. Try again in a moment.');
      }
    } catch {
      setSaveError(networkError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="patient-dialog"
      aria-labelledby="patient-form-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) dismiss();
      }}
    >
      <form className="patient-form" noValidate onSubmit={submit}>
        <header className="patient-form-header">
          <h2 id="patient-form-title">
            {patient ? 'Edit patient' : 'Add patient'}
          </h2>
          <p>Enter at least one name and a birth date.</p>
        </header>
        <div className="patient-form-body">
          <fieldset disabled={saving} className="patient-form-section">
            <legend>Patient details</legend>
            <div className="patient-form-grid">
              <div className="form-field">
                <label htmlFor="patient-given-names">Given names</label>
                <input
                  id="patient-given-names"
                  name="given_names"
                  defaultValue={patient?.given_names}
                  {...errorAttributes('given_names')}
                />
                {errorMessage('given_names')}
              </div>
              <div className="form-field">
                <label htmlFor="patient-family-name">Family name</label>
                <input
                  id="patient-family-name"
                  name="family_name"
                  defaultValue={patient?.family_name}
                  {...errorAttributes('family_name')}
                />
                {errorMessage('family_name')}
              </div>
              <div className="form-field">
                <label htmlFor="patient-birth-date">Birth date</label>
                <input
                  id="patient-birth-date"
                  type="date"
                  name="birth_date"
                  required
                  max={today}
                  defaultValue={patient?.birth_date}
                  {...errorAttributes('birth_date')}
                />
                {errorMessage('birth_date')}
              </div>
              <div className="form-field">
                <label htmlFor="patient-last-visit">Last visit</label>
                <input
                  id="patient-last-visit"
                  type="date"
                  name="last_visit"
                  max={today}
                  defaultValue={patient?.last_visit ?? ''}
                  {...errorAttributes('last_visit')}
                />
                {errorMessage('last_visit')}
              </div>
              <label>
                Status
                <input name="status" defaultValue={patient?.status} />
              </label>
              <div className="form-field">
                <label htmlFor="patient-blood-type">Blood type</label>
                <select
                  id="patient-blood-type"
                  name="blood_type"
                  defaultValue={patient?.blood_type ?? ''}
                >
                  <option value="">Not recorded</option>
                  {Object.keys(bloodTypes).map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="patient-allergies">Allergies</label>
                <textarea
                  id="patient-allergies"
                  name="allergies"
                  rows={3}
                  defaultValue={patient?.allergies.join('\n')}
                  aria-describedby="allergies-format"
                />
                <small id="allergies-format">One allergy per line</small>
              </div>
              <div className="form-field">
                <label htmlFor="patient-conditions">Conditions</label>
                <textarea
                  id="patient-conditions"
                  name="conditions"
                  rows={3}
                  defaultValue={patient?.conditions.join('\n')}
                  aria-describedby="conditions-format"
                />
                <small id="conditions-format">One condition per line</small>
              </div>
            </div>
          </fieldset>
          <fieldset disabled={saving} className="patient-form-section">
            <legend>Contact information</legend>
            <div className="patient-form-grid">
              <div className="form-field">
                <label htmlFor="patient-email">Email</label>
                <input
                  id="patient-email"
                  type="email"
                  name="email"
                  defaultValue={patient?.contact_info?.email ?? ''}
                  {...errorAttributes('email')}
                />
                {errorMessage('email')}
              </div>
              <label>
                Phone
                <input
                  type="tel"
                  name="phone"
                  defaultValue={patient?.contact_info?.phone ?? ''}
                />
              </label>
            </div>
          </fieldset>
          <fieldset disabled={saving} className="patient-form-section">
            <legend>Address</legend>
            <div className="patient-form-grid">
              <label className="wide-field">
                Address line 1
                <input
                  name="line1"
                  defaultValue={patient?.address?.line1 ?? ''}
                />
              </label>
              <label className="wide-field">
                Address line 2
                <input
                  name="line2"
                  defaultValue={patient?.address?.line2 ?? ''}
                />
              </label>
              <label>
                City
                <input
                  name="city"
                  defaultValue={patient?.address?.city ?? ''}
                />
              </label>
              <label>
                State or region
                <input
                  name="region"
                  defaultValue={patient?.address?.region ?? ''}
                />
              </label>
              <label>
                Postal code
                <input
                  name="postal_code"
                  defaultValue={patient?.address?.postal_code ?? ''}
                />
              </label>
              <label>
                Country
                <input
                  name="country"
                  defaultValue={patient?.address?.country ?? ''}
                />
              </label>
            </div>
          </fieldset>
        </div>
        <footer className="patient-form-footer">
          {saveError && (
            <p className="save-error" role="alert">
              {saveError}
            </p>
          )}
          <div className="patient-form-actions">
            <button
              type="button"
              className="secondary-action"
              onClick={dismiss}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="primary-action" disabled={saving}>
              {saving ? 'Saving…' : patient ? 'Save changes' : 'Add patient'}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
