import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { subjectFormSchema } from '../../utils/validation.js';
import { extractApiError } from '../../api/client.js';
import { Modal } from '../../components/ui/Modal.jsx';
import { Input, Textarea } from '../../components/ui/Input.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Alert } from '../../components/ui/Alert.jsx';

export function SubjectFormModal({ open, onClose, initialSubject, defaultValues, onSave }) {
  const isEdit = Boolean(initialSubject);
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(subjectFormSchema),
    defaultValues: {
      name: '',
      code: '',
      department: '',
      semester: '',
      credits: '',
      defaultInstitution: '',
      description: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    setServerError('');
    if (initialSubject) {
      reset({
        name: initialSubject.name || '',
        code: initialSubject.code || '',
        department: initialSubject.department || '',
        semester: initialSubject.semester || '',
        credits: initialSubject.credits !== null && initialSubject.credits !== undefined
          ? String(initialSubject.credits)
          : '',
        defaultInstitution: initialSubject.defaultInstitution || '',
        description: initialSubject.description || '',
      });
    } else {
      reset({
        name: '',
        code: '',
        department: defaultValues?.department || '',
        semester: '',
        credits: '',
        defaultInstitution: defaultValues?.institutionName || '',
        description: '',
      });
    }
  }, [open, initialSubject, defaultValues, reset]);

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const payload = {
        ...values,
        code: values.code.trim().toUpperCase(),
        credits: values.credits && values.credits.trim() !== '' ? Number(values.credits) : null,
      };
      await onSave(payload);
      onClose();
    } catch (err) {
      setServerError(extractApiError(err, 'Unable to save subject.').message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Subject' : 'Create Subject'}
      description={
        isEdit
          ? 'Update course details for this subject.'
          : 'Add a subject to organize its syllabus, study materials, and question papers.'
      }
      maxWidth="max-w-xl"
    >
      {serverError && (
        <Alert variant="error" className="mb-4">
          {serverError}
        </Alert>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Subject Name"
              placeholder="Database Management Systems"
              required
              error={errors.name?.message}
              {...register('name')}
            />
          </div>
          <Input
            label="Subject Code"
            placeholder="CS301"
            required
            error={errors.code?.message}
            {...register('code')}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Department"
              placeholder="Computer Science & Engineering"
              required
              error={errors.department?.message}
              {...register('department')}
            />
          </div>
          <Input
            label="Semester"
            placeholder="Sem 5"
            required
            error={errors.semester?.message}
            {...register('semester')}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Credits"
            type="number"
            step="0.5"
            min="0"
            max="20"
            placeholder="4"
            error={errors.credits?.message}
            {...register('credits')}
          />
          <div className="sm:col-span-2">
            <Input
              label="Default Institution (Optional)"
              placeholder="Used as header default during export"
              error={errors.defaultInstitution?.message}
              {...register('defaultInstitution')}
            />
          </div>
        </div>

        <Textarea
          label="Description (Optional)"
          placeholder="Brief overview of course objectives or unit coverage..."
          rows={3}
          error={errors.description?.message}
          {...register('description')}
        />

        <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Create subject'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
