import { useState } from 'react'
import { LANGUAGES } from '@/features/jobs/constants'
import { LanguageSelect } from '@/features/jobs/language-select'
import { UploadCard } from '@/features/jobs/upload-card'
import { SOURCE_LANGUAGES } from './constants'
import { useCreateTranslation } from './queries'

export function UploadForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [sourceLanguage, setSourceLanguage] = useState('auto')
  const [targetLanguage, setTargetLanguage] = useState('vi')
  const create = useCreateTranslation()

  const handleSubmit = (file: File) => {
    // Passed here, not to the hook, so leaving the form during the upload cancels the jump.
    create.mutate(
      { file, sourceLanguage, targetLanguage },
      { onSuccess: (translation) => onCreated(String(translation.id)) },
    )
  }

  return (
    <UploadCard
      readyHint="Ready to translate. Choose again to replace it."
      note="A long paper takes a few minutes."
      submitLabel="Translate"
      pending={create.isPending}
      serverError={create.error}
      onPick={create.reset}
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <LanguageSelect
          label="From"
          value={sourceLanguage}
          options={SOURCE_LANGUAGES}
          onChange={setSourceLanguage}
        />
        <LanguageSelect
          label="To"
          value={targetLanguage}
          options={LANGUAGES}
          onChange={setTargetLanguage}
        />
      </div>
    </UploadCard>
  )
}
