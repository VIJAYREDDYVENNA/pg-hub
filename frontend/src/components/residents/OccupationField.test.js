import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { OccupationField } from './ResidentBits';

/** A bare form around the field, reporting what would be submitted. */
function Host({ initial = '', onSubmit }) {
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm({
    defaultValues: { occupation: initial },
  });
  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <OccupationField register={register} errors={errors} watch={watch} setValue={setValue} />
      <button type="submit">Save</button>
    </form>
  );
}

const setup = (initial) => {
  const onSubmit = jest.fn();
  render(<Host initial={initial} onSubmit={onSubmit} />);
  return { onSubmit, user: userEvent.setup() };
};

const pick = () => screen.getByLabelText('Occupation');
const box = () => screen.queryByLabelText('Occupation, typed in');
const save = async (user) => user.click(screen.getByRole('button', { name: 'Save' }));

test('a listed occupation is submitted as its plain text', async () => {
  const { onSubmit, user } = setup();
  expect(box()).not.toBeInTheDocument();

  await user.selectOptions(pick(), 'IT professional');
  await save(user);

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ occupation: 'IT professional' }), expect.anything(),
  );
});

test('Other opens a box and submits whatever is typed there', async () => {
  const { onSubmit, user } = setup();

  await user.selectOptions(pick(), '__other__');
  await user.type(box(), 'Chartered accountant');
  await save(user);

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ occupation: 'Chartered accountant' }), expect.anything(),
  );
});

test('an occupation no list would have guessed loads back into the box', () => {
  setup('Merchant navy officer');
  expect(pick()).toHaveValue('__other__');
  expect(box()).toHaveValue('Merchant navy officer');
});

test('an occupation on the list loads as that choice, with no box', () => {
  setup('Student');
  expect(pick()).toHaveValue('Student');
  expect(box()).not.toBeInTheDocument();
});

test('going back to a listed occupation drops the typed-in text', async () => {
  const { onSubmit, user } = setup('Merchant navy officer');

  await user.selectOptions(pick(), 'Student');
  expect(box()).not.toBeInTheDocument();
  await save(user);

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ occupation: 'Student' }), expect.anything(),
  );
});

test('Not specified clears the occupation', async () => {
  const { onSubmit, user } = setup('Student');

  await user.selectOptions(pick(), '');
  await save(user);

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ occupation: '' }), expect.anything(),
  );
});
