import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ApiError } from '@/lib/api/api-error'
import { SOURCE_LANGUAGES, TARGET_LANGUAGES } from './constants'
import { FileDropZone } from './file-drop-zone'
import { LanguageSelect } from './language-select'
import { useCreateTranslation } from './queries'
import { fileProblem } from './service'

function uploadMessage(error: Error): string {
  if (error instanceof ApiError && error.httpStatus === 413) return 'This file is too large.'
  return error.message
}

export function UploadForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [file, setFile] = useState<File>()
  const [problem, setProblem] = useState('')
  const [sourceLanguage, setSourceLanguage] = useState('auto')
  const [targetLanguage, setTargetLanguage] = useState('vi')
  const create = useCreateTranslation()
  const error = problem || (create.error ? uploadMessage(create.error) : '')

  const handlePick = (picked: File) => {
    const reason = fileProblem(picked)
    create.reset()
    setProblem(reason)
    setFile(reason ? undefined : picked)
  }

  const handleStart = () => {
    if (!file) return
    // Passed here, not to the hook, so leaving the form during the upload cancels the jump.
    create.mutate(
      { file, sourceLanguage, targetLanguage },
      { onSuccess: (translation) => onCreated(String(translation.id)) },
    )
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <FileDropZone fileName={file?.name} onPick={handlePick} />
        {error ? (
          <div role="alert" className="border border-destructive px-2.5 py-2 text-destructive">
            {error}
          </div>
        ) : null}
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
            options={TARGET_LANGUAGES}
            onChange={setTargetLanguage}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <span className="text-muted-foreground">A long paper takes a few minutes.</span>
          <Button size="lg" className="px-4" disabled={!file || create.isPending} onClick={handleStart}>
            {create.isPending ? 'Uploading…' : 'Translate'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
