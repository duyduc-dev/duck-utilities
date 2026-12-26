import { useId } from "react";
import { Tabs, TabsList, TabsTrigger } from "@duckutils/ui-kit/components/Tabs";
import type { Choice } from "../models";

interface ChoiceGroupProps<Value extends string> {
  label: string;
  value: Value;
  choices: Choice<Value>[];
  onChange: (value: Value) => void;
}

/** One of a few, side by side: the arrows move between them. */
export function ChoiceGroup<Value extends string>({
  label,
  value,
  choices,
  onChange,
}: ChoiceGroupProps<Value>) {
  const id = useId();

  return (
    <div>
      <p id={id} className="mb-1 font-medium">
        {label}
      </p>
      <Tabs value={value} onValueChange={onChange}>
        <TabsList activateOnFocus aria-labelledby={id}>
          {choices.map((choice) => (
            <TabsTrigger key={choice.value} value={choice.value} className="px-3">
              {choice.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </div>
  );
}
