"use client";

import { Lock } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BadgeLink } from "@/components/shared/BadgeLink";
import { modelOrAccessGroupHref, teamDetailHref } from "@/utils/entityLinks";

import { ResourceLink } from "./ResourceLink";
import { BadgeRow, SectionCard, SubHead } from "./SectionCard";

const VISIBLE_MODELS = 8;

interface AccessCardProps {
  models: readonly string[];
  team: { id: string; name: string } | null;
  accessGroupNames: ReadonlySet<string> | undefined;
}

export function AccessCard({ models, team, accessGroupNames }: AccessCardProps) {
  const { t } = useTranslation();

  return (
    <SectionCard icon={Lock} title={t("keyDetail.overview.access.title")} testId="key-access-card">
      <ModelList models={models} team={team} accessGroupNames={accessGroupNames} />
    </SectionCard>
  );
}

function ModelList({
  models,
  team,
  accessGroupNames,
}: {
  models: readonly string[];
  team: { id: string; name: string } | null;
  accessGroupNames: ReadonlySet<string> | undefined;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const matching = needle ? models.filter((model) => model.toLowerCase().includes(needle)) : models;
  const shown = expanded ? matching : matching.slice(0, VISIBLE_MODELS);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <SubHead title={t("keyDetail.overview.access.models")} count={models.length || undefined} />
      {models.length === 0 ? (
        <p className="m-0">
          {team ? (
            <>
              {t("keyDetail.overview.access.everyTeamModelPrefix")}
              <ResourceLink href={teamDetailHref(team.id)}>{team.name}</ResourceLink>
              {t("keyDetail.overview.access.everyTeamModelSuffix")}
            </>
          ) : (
            t("keyDetail.overview.access.everyProxyModel")
          )}
          <span className="text-muted-foreground">{t("keyDetail.overview.access.noModelList")}</span>
        </p>
      ) : null}
      {expanded && models.length > VISIBLE_MODELS ? (
        <Input
          className="h-8 max-w-[280px]"
          placeholder={t("keyDetail.overview.access.searchModels")}
          aria-label={t("keyDetail.overview.access.searchModels")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      ) : null}
      {models.length > 0 ? (
        <BadgeRow>
          {shown.map((model) => (
            <BadgeLink
              key={model}
              href={modelOrAccessGroupHref(model, accessGroupNames)}
              className="min-w-0 break-words"
            >
              {model}
            </BadgeLink>
          ))}
          {!expanded && models.length > VISIBLE_MODELS ? (
            <Button variant="ghost" size="sm" onClick={() => setExpanded(true)}>
              {t("keyDetail.overview.access.moreModels", { count: models.length - VISIBLE_MODELS })}
            </Button>
          ) : null}
        </BadgeRow>
      ) : null}
      {expanded ? (
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setExpanded(false);
              setQuery("");
            }}
          >
            {t("keyDetail.overview.limitTable.showFewer")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
