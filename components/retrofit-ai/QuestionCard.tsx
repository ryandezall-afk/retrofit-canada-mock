"use client";

/**
 * Renders a single assessment question card supporting list, 3-column picture-tile grid,
 * multi-choice with exclusive options, numeric/unit inputs, inline "Other" text inputs,
 * and an accessible lightbox for guide illustrations and reference photos.
 */

import { Fragment, useState } from "react";
import Image from "next/image";
import { Check, Expand, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { OTHER_TEXT_MAX_LENGTH } from "@/data/questions";
import type {
  AnswerValue,
  QuestionConfig,
  QuestionImage,
  QuestionOption,
} from "@/types";

/** https:// guide photos go through next/image so phones get a resized copy. */
function isRemotePhoto(image: QuestionImage): boolean {
  return image.src.startsWith("https://");
}

interface QuestionCardProps {
  question: QuestionConfig;
  value: AnswerValue | undefined;
  unitValue?: string;
  /** Text typed into "Other" boxes, keyed by each option's textField. */
  optionTexts?: Record<string, string>;
  onOptionTextChange?: (field: string, text: string) => void;
  excludedValues?: string[];
  error?: string | null;
  onChange: (value: AnswerValue) => void;
  onUnitChange?: (unit: string) => void;
  onUnknown?: () => void;
  onEnterSubmit?: () => void;
  standalone?: boolean;
}

export default function QuestionCard({
  question,
  value,
  unitValue,
  optionTexts = {},
  onOptionTextChange,
  excludedValues = [],
  error,
  onChange,
  onUnitChange,
  onUnknown,
  onEnterSubmit,
  standalone = false,
}: QuestionCardProps) {
  const [enlargedImage, setEnlargedImage] = useState<QuestionImage | null>(
    null
  );

  const examples = question.examples ?? [];
  const hasExamples = examples.length > 0;
  const portraitExamples = question.examplesLayout === "portrait";
  const stringValue = typeof value === "string" ? value : "";
  const arrayValue = Array.isArray(value) ? value : [];

  // Picture grid: options with a picture become tiles, the rest small links
  const isGrid = question.type === "single_choice" && question.layout === "grid";
  const tileOptions = (question.options ?? []).filter((option) => option.image);
  const linkOptions = (question.options ?? []).filter((option) => !option.image);
  const selectedTile = tileOptions.find((option) => option.value === stringValue);

  const handleMultiToggle = (optValue: string, exclusive?: boolean) => {
    if (arrayValue.includes(optValue)) {
      onChange(arrayValue.filter((item) => item !== optValue));
      return;
    }

    if (exclusive) {
      onChange([optValue]);
      return;
    }

    const exclusiveValues = new Set(
      (question.options ?? [])
        .filter((opt) => opt.exclusive)
        .map((opt) => opt.value)
    );

    onChange([
      ...arrayValue.filter((item) => !exclusiveValues.has(item)),
      optValue,
    ]);
  };

  const renderOptionContent = (option: QuestionOption) => (
    <>
      {option.image && (
        <img
          src={option.image.src}
          alt=""
          aria-hidden="true"
          className="h-12 w-16 shrink-0 rounded-md border border-slate-200 bg-white object-cover"
        />
      )}

      <span className="min-w-0">
        <span className="block font-roboto text-sm font-medium leading-snug">
          {option.label}
        </span>
        {option.description && (
          <span className="mt-0.5 block font-roboto text-xs leading-snug text-slate-500">
            {option.description}
          </span>
        )}
      </span>
    </>
  );

  // Short answer box shown under a selected "Other" option
  const renderOptionText = (option: QuestionOption, isSelected: boolean) => {
    if (!option.textField || !isSelected) return null;
    const field = option.textField;
    const inputId = `${question.id}-${field}`;
    const isYear = option.textInput === "year";

    return (
      <div className="pl-4">
        <label
          htmlFor={inputId}
          className="mb-1 block text-xs font-medium text-slate-600"
        >
          {option.textLabel ?? `Please describe (${option.label})`}
        </label>
        <input
          id={inputId}
          type="text"
          inputMode={isYear ? "numeric" : undefined}
          value={optionTexts[field] ?? ""}
          maxLength={isYear ? 4 : OTHER_TEXT_MAX_LENGTH}
          placeholder={option.textPlaceholder}
          onChange={(event) => onOptionTextChange?.(field, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && onEnterSubmit) {
              event.preventDefault();
              onEnterSubmit();
            }
          }}
          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-800 focus:border-rc-red focus:outline-none focus:ring-1 focus:ring-rc-red"
        />
      </div>
    );
  };

  return (
    <div
      className={cn(
        standalone &&
          "mx-auto w-full max-w-[440px] rounded-2xl border border-rc-light bg-white p-5 shadow-md sm:p-6"
      )}
    >
      {/* Question prompt & helper text */}
      <div>
        <h3 className="font-saira text-xl font-semibold leading-snug text-rc-navy sm:text-2xl">
          {question.prompt}
        </h3>

        {question.description && (
          <p className="mt-2 font-roboto text-sm leading-relaxed text-slate-600">
            {question.description}
          </p>
        )}
      </div>

      {/* Optional Reference / Example Pictures (stacked vertically for mobile) */}
      {hasExamples && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {examples.length === 1 ? "Example reference" : "Example references"}
          </p>

          <div
            className={cn(
              "grid gap-2.5",
              examples.length === 1
                ? "grid-cols-1"
                : examples.length === 3 || portraitExamples
                ? "grid-cols-3"
                : "grid-cols-2"
            )}
          >
            {examples.map((img, index) => (
              <button
                key={`${img.src}-${index}`}
                type="button"
                onClick={() => setEnlargedImage(img)}
                className="group overflow-hidden rounded-lg border border-slate-200 bg-white text-left transition hover:border-rc-navy active:scale-[0.99]"
              >
                <div
                  className={cn(
                    "relative w-full overflow-hidden bg-slate-100",
                    portraitExamples
                      ? "aspect-[3/4]"
                      : examples.length === 1
                      ? "aspect-[16/10]"
                      : "aspect-[4/3]"
                  )}
                >
                  {isRemotePhoto(img) ? (
                    <Image
                      src={img.src}
                      alt={img.alt}
                      fill
                      sizes="(max-width: 480px) 50vw, 220px"
                      className="object-cover transition duration-200 group-hover:scale-[1.02]"
                      style={{ objectPosition: img.position }}
                    />
                  ) : (
                    // Local diagrams are shown whole (object-contain) so no labels get cropped
                    <img
                      src={img.src}
                      alt={img.alt}
                      className="h-full w-full object-contain transition duration-200 group-hover:scale-[1.02]"
                    />
                  )}
                  <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/60 p-1 text-white">
                    <Expand className="h-3 w-3" />
                  </span>
                </div>

                {img.caption && (
                  <p className="px-2 py-1.5 text-xs font-medium text-slate-700">
                    {img.caption}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Answer Controls (single-column thumb-friendly layout) */}
      <div className="mt-5">
        {isGrid && (
          <div>
            <div
              className="grid grid-cols-3 gap-2"
              role="radiogroup"
              aria-label={question.prompt}
            >
              {tileOptions.map((option) => {
                const isSelected = stringValue === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={option.label}
                    onClick={() => onChange(option.value)}
                    className={cn(
                      "relative flex flex-col overflow-hidden rounded-xl border bg-white text-left transition active:scale-[0.98]",
                      isSelected
                        ? "border-rc-red ring-1 ring-rc-red"
                        : "border-slate-200 hover:border-slate-300"
                    )}
                  >
                    <img
                      src={option.image?.src}
                      alt=""
                      aria-hidden="true"
                      className="aspect-[4/3] w-full bg-slate-50 object-cover"
                    />
                    <span
                      className={cn(
                        "flex min-h-[40px] items-center justify-center px-1.5 py-1.5 text-center font-roboto text-xs font-medium leading-tight",
                        isSelected ? "bg-red-50/60 text-rc-navy" : "text-slate-700"
                      )}
                    >
                      {option.shortLabel ?? option.label}
                    </span>
                    {isSelected && (
                      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-rc-red text-white">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Full name and hint for the picked tile only */}
            {selectedTile && (
              <div
                className="mt-3 border-l-2 border-rc-red bg-slate-50 px-3 py-2"
                aria-live="polite"
              >
                <p className="font-roboto text-sm font-medium text-rc-navy">
                  {selectedTile.label}
                </p>
                {selectedTile.description && (
                  <p className="mt-0.5 font-roboto text-xs leading-snug text-slate-600">
                    {selectedTile.description}
                  </p>
                )}
              </div>
            )}

            {linkOptions.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
                {linkOptions.map((option) => {
                  const isSelected = stringValue === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onChange(option.value)}
                      className={cn(
                        "inline-flex items-center gap-1 text-sm font-medium underline",
                        isSelected
                          ? "text-rc-red"
                          : "text-slate-500 hover:text-rc-red"
                      )}
                    >
                      {isSelected && <Check className="h-4 w-4" />}
                      {option.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {question.type === "single_choice" && !isGrid && (
          <div
            className="space-y-2.5"
            role="radiogroup"
            aria-label={question.prompt}
          >
            {(question.options ?? []).map((option) => {
              const isExcluded = excludedValues.includes(option.value);
              const isSelected = stringValue === option.value;

              return (
                <Fragment key={option.value}>
                  <button
                    type="button"
                    disabled={isExcluded}
                    aria-pressed={isSelected}
                    onClick={() => onChange(option.value)}
                    className={cn(
                      "flex min-h-[50px] w-full items-center gap-3.5 rounded-xl border px-4 py-3 text-left transition active:scale-[0.99]",
                      isSelected
                        ? "border-rc-red bg-red-50/60 text-rc-navy ring-1 ring-rc-red"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                      isExcluded && "cursor-not-allowed opacity-40"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition",
                        isSelected
                          ? "border-rc-red bg-rc-red text-white"
                          : "border-slate-300 bg-white"
                      )}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5" />}
                    </span>

                    {renderOptionContent(option)}
                  </button>
                  {renderOptionText(option, isSelected)}
                </Fragment>
              );
            })}
          </div>
        )}

        {question.type === "multi_choice" && (
          <div
            className="space-y-2.5"
            role="group"
            aria-label={question.prompt}
          >
            {(question.options ?? []).map((option) => {
              const isSelected = arrayValue.includes(option.value);

              return (
                <Fragment key={option.value}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    onClick={() =>
                      handleMultiToggle(option.value, option.exclusive)
                    }
                    className={cn(
                      "flex min-h-[50px] w-full items-center gap-3.5 rounded-xl border px-4 py-3 text-left transition active:scale-[0.99]",
                      isSelected
                        ? "border-rc-red bg-red-50/60 text-rc-navy ring-1 ring-rc-red"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded border transition",
                        isSelected
                          ? "border-rc-red bg-rc-red text-white"
                          : "border-slate-300 bg-white"
                      )}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5" />}
                    </span>

                    {renderOptionContent(option)}
                  </button>
                  {renderOptionText(option, isSelected)}
                </Fragment>
              );
            })}
          </div>
        )}

        {(question.type === "text" || question.type === "number") && (
          <div>
            <label htmlFor={question.id} className="sr-only">
              {question.prompt}
            </label>

            <div className="flex items-stretch gap-2.5">
              <div className="relative flex min-w-0 flex-1 items-center">
                {question.prefix && (
                  <span className="pointer-events-none absolute left-3.5 font-medium text-slate-500">
                    {question.prefix}
                  </span>
                )}

                <input
                  id={question.id}
                  type={question.type}
                  value={stringValue}
                  min={question.min}
                  max={question.max}
                  step={question.step}
                  maxLength={question.maxLength}
                  placeholder={question.placeholder}
                  onChange={(event) => {
                    const raw = event.target.value;
                    onChange(question.uppercase ? raw.toUpperCase() : raw);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && onEnterSubmit) {
                      event.preventDefault();
                      onEnterSubmit();
                    }
                  }}
                  className={cn(
                    "w-full rounded-xl border bg-white py-3.5 text-base text-slate-800 transition focus:outline-none focus:ring-1",
                    error
                      ? "border-red-500 focus:border-red-500 focus:ring-red-500"
                      : "border-slate-300 focus:border-rc-red focus:ring-rc-red",
                    question.prefix ? "pl-8" : "pl-4",
                    question.suffix ? "pr-20" : "pr-4"
                  )}
                />

                {question.suffix && (
                  <span className="pointer-events-none absolute right-3.5 text-xs font-medium text-slate-500">
                    {question.suffix}
                  </span>
                )}
              </div>

              {question.unitOptions && question.unitOptions.length > 0 && (
                <select
                  aria-label={`${question.reviewLabel} unit`}
                  value={unitValue ?? question.defaultUnit ?? ""}
                  onChange={(event) => onUnitChange?.(event.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-3.5 text-sm font-medium text-slate-800 focus:border-rc-red focus:outline-none"
                >
                  {question.unitOptions.map((unit) => (
                    <option key={unit.value} value={unit.value}>
                      {unit.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}

        {question.allowUnknown && (
          <button
            type="button"
            onClick={() => {
              if (onUnknown) {
                onUnknown();
              } else {
                onChange("");
              }
            }}
            className="mt-4 inline-block text-sm font-medium text-slate-500 underline hover:text-rc-red"
          >
            {question.unknownLabel ?? "I don't know"}
          </button>
        )}

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
          >
            {error}
          </p>
        )}
      </div>

      {/* Lightbox for enlarged example image */}
      {enlargedImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={enlargedImage.alt}
          onClick={() => setEnlargedImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-lg overflow-hidden rounded-2xl bg-white p-3 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setEnlargedImage(null)}
              aria-label="Close image preview"
              className="absolute right-3 top-3 rounded-full bg-black/70 p-1.5 text-white hover:bg-black"
            >
              <X className="h-4 w-4" />
            </button>

            {isRemotePhoto(enlargedImage) ? (
              <Image
                src={enlargedImage.src}
                alt={enlargedImage.alt}
                width={enlargedImage.width ?? 1200}
                height={enlargedImage.height ?? 900}
                sizes="(max-width: 560px) 100vw, 512px"
                className="h-auto max-h-[75vh] w-full rounded-xl object-contain"
              />
            ) : (
              <img
                src={enlargedImage.src}
                alt={enlargedImage.alt}
                className="max-h-[75vh] w-full rounded-xl object-contain"
              />
            )}

            {enlargedImage.caption && (
              <p className="mt-2 px-1 text-sm font-medium text-rc-navy">
                {enlargedImage.caption}
              </p>
            )}
            {enlargedImage.credit && (
              <p className="mt-0.5 px-1 text-xs text-slate-500">
                {enlargedImage.credit}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
