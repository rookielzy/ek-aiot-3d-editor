<template>
  <section class="ek-workbench__timeline-dock" :aria-label="t('reactWorkbench.timeline.panel.label')">
    <div v-if="!activeTimeline" class="ek-timeline-empty-card">
      <div class="ek-timeline-empty-card__icon" aria-hidden="true">
        <PhFilmSlate :size="20" weight="duotone" />
      </div>
      <div class="ek-timeline-empty-card__copy">
        <strong>{{ t("reactWorkbench.timeline.emptyTitle") }}</strong>
        <p>{{ t("reactWorkbench.timeline.empty") }}</p>
      </div>
      <button
        type="button"
        class="ek-timeline__primary-btn"
        @click="handleCreateTimeline"
      >
        <PhPlus :size="14" weight="bold" aria-hidden="true" />
        <span>{{ t("reactWorkbench.timeline.create") }}</span>
      </button>
    </div>

    <div v-else class="ek-timeline">
      <div class="ek-timeline__topbar">
        <div class="ek-timeline__identity">
          <input
            v-if="renaming"
            ref="renameInputRef"
            v-model="renameDraft"
            type="text"
            class="ek-timeline__rename-input"
            :aria-label="t('reactWorkbench.timeline.rename')"
            :placeholder="t('reactWorkbench.timeline.namePlaceholder')"
            @blur="handleCommitRename"
            @keydown.enter.prevent="handleCommitRename"
            @keydown.escape.prevent="renaming = false"
          />
          <template v-else-if="timelines.length > 1">
            <InspectorSelect
              :aria-label="t('reactWorkbench.timeline.select')"
              :value="activeTimeline.id"
              :i18n="i18n"
              :options="timelines.map((entry) => ({ value: entry.id, label: entry.name }))"
              :on-commit="selectTimeline"
            />
            <button
              type="button"
              class="ek-timeline__icon-btn"
              :aria-label="t('reactWorkbench.timeline.rename')"
              :title="t('reactWorkbench.timeline.rename')"
              @click="handleStartRename"
            >
              <PhPencilSimple :size="14" aria-hidden="true" />
            </button>
          </template>
          <button
            v-else
            type="button"
            class="ek-timeline__title-btn"
            :aria-label="t('reactWorkbench.timeline.rename')"
            :title="t('reactWorkbench.timeline.rename')"
            @click="handleStartRename"
          >
            <span class="ek-timeline__title">{{ activeTimeline.name }}</span>
            <PhPencilSimple :size="12" class="ek-timeline__title-edit-icon" aria-hidden="true" />
          </button>

          <button
            type="button"
            class="ek-timeline__icon-btn"
            :aria-label="t('reactWorkbench.timeline.new')"
            :title="t('reactWorkbench.timeline.new')"
            @click="handleCreateTimeline"
          >
            <PhPlus :size="14" weight="bold" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="ek-timeline__icon-btn ek-timeline__icon-btn--danger"
            :aria-label="t('reactWorkbench.timeline.delete')"
            :title="t('reactWorkbench.timeline.delete')"
            @click="handleDeleteTimeline"
          >
            <PhTrash :size="14" aria-hidden="true" />
          </button>
        </div>

        <div class="ek-timeline__transport">
          <button type="button" class="ek-timeline__play-btn" :disabled="!runtime" @click="handlePlayPause">
            <PhPause v-if="isPlaying" :size="13" weight="fill" aria-hidden="true" />
            <PhPlay v-else :size="13" weight="fill" aria-hidden="true" />
            <span>{{ t(isPlaying ? "reactWorkbench.timeline.pause" : "reactWorkbench.timeline.play") }}</span>
          </button>
          <button
            type="button"
            :class="['ek-timeline__stop-btn', { 'ek-timeline__stop-btn--active': isPreviewActive }]"
            :disabled="!isPreviewActive"
            @click="handleStopPreview"
          >
            <PhStop :size="12" weight="fill" aria-hidden="true" />
            <span>{{ t("reactWorkbench.timeline.stopPreview") }}</span>
          </button>
          <span v-if="isPreviewActive" class="ek-timeline__preview-badge">
            <span class="ek-timeline__preview-dot" aria-hidden="true" />
            {{ t("reactWorkbench.timeline.previewing") }}
          </span>
          <span class="ek-timeline__time-pill">
            {{ `${clampedPlayhead.toFixed(2)}s / ${effectiveDuration.toFixed(1)}s` }}
          </span>
          <label class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.duration") }}</span>
            <InspectorNumberInput
              :key="`${activeTimeline.id}:duration`"
              :aria-label="t('reactWorkbench.timeline.duration')"
              :value="activeTimeline.durationSeconds"
              min="0.1"
              step="0.5"
              :on-commit="handleDurationCommit"
            />
          </label>
        </div>

        <div class="ek-timeline__right-controls">
          <label class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.trigger.label") }}</span>
            <InspectorSelect
              :aria-label="t('reactWorkbench.timeline.trigger.label')"
              :value="triggerMode"
              :i18n="i18n"
              :options="[
                { value: 'none', label: t('reactWorkbench.timeline.trigger.none') },
                { value: 'scene-load', label: t('reactWorkbench.timeline.trigger.sceneLoad') },
                { value: 'click', label: t('reactWorkbench.timeline.trigger.click') }
              ]"
              :on-commit="handleTriggerModeChange"
            />
          </label>
          <InspectorSelect
            v-if="triggerMode === 'click' && candidates.length > 0"
            :aria-label="t('reactWorkbench.timeline.trigger.target')"
            :value="triggerTargetNodeId"
            :i18n="i18n"
            :options="candidates.map((candidate) => ({ value: candidate.id, label: candidate.name }))"
            :on-commit="handleTriggerTargetChange"
          />

          <PopoverRoot :open="addOpen" @update:open="handleAddOpenChange">
            <PopoverTrigger as-child>
              <button
                ref="addTriggerRef"
                type="button"
                class="ek-timeline__add-btn"
                :aria-expanded="addOpen"
              >
                <PhPlus :size="13" weight="bold" aria-hidden="true" />
                <span>{{ t("reactWorkbench.timeline.add.button") }}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent
              :theme="pickerTheme"
              side="top"
              align="end"
              :side-offset="8"
              :collision-padding="12"
              content-class="ek-timeline-picker"
            >
              <header class="ek-timeline-picker__header">
                <div>
                  <h3>{{ t("reactWorkbench.timeline.add.title") }}</h3>
                  <p>{{ t("reactWorkbench.timeline.add.subtitle") }}</p>
                </div>
                <button
                  type="button"
                  class="ek-timeline__icon-btn"
                  :aria-label="t('reactWorkbench.timeline.add.close')"
                  @click="addOpen = false"
                >
                  <PhX :size="14" aria-hidden="true" />
                </button>
              </header>

              <div class="ek-timeline-picker__tabs" role="tablist" :aria-label="t('reactWorkbench.timeline.add.title')">
                <button
                  type="button"
                  role="tab"
                  :aria-selected="pickerTab === 'property'"
                  class="ek-timeline-picker__tab"
                  @click="pickerTab = 'property'"
                >
                  <PhSlidersHorizontal :size="13" aria-hidden="true" />
                  <span>{{ t("reactWorkbench.timeline.add.tab.property") }}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="pickerTab === 'motion'"
                  class="ek-timeline-picker__tab"
                  @click="pickerTab = 'motion'"
                >
                  <PhSparkle :size="13" aria-hidden="true" />
                  <span>{{ t("reactWorkbench.timeline.add.tab.motion") }}</span>
                  <span v-if="motionCandidates.length > 0" class="ek-timeline-picker__count">{{ motionCandidates.length }}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="pickerTab === 'camera'"
                  class="ek-timeline-picker__tab"
                  @click="pickerTab = 'camera'"
                >
                  <PhCamera :size="13" aria-hidden="true" />
                  <span>{{ t("reactWorkbench.timeline.add.tab.camera") }}</span>
                  <span v-if="cameraCandidates.length > 0" class="ek-timeline-picker__count">{{ cameraCandidates.length }}</span>
                </button>
              </div>

              <div class="ek-timeline-picker__content">
                <template v-if="pickerTab === 'property'">
                  <p v-if="candidates.length === 0" class="ek-timeline-picker__empty">
                    {{ t("reactWorkbench.timeline.add.noNodes") }}
                  </p>
                  <div v-else class="ek-timeline-picker__property-form">
                    <div class="ek-timeline-picker__section">
                      <span class="ek-timeline-picker__section-label">{{ t("reactWorkbench.timeline.track.node") }}</span>
                      <div class="ek-timeline-picker__chips" role="group" :aria-label="t('reactWorkbench.timeline.track.node')">
                        <button
                          v-for="candidate in candidates"
                          :key="candidate.id"
                          type="button"
                          class="ek-timeline-picker__chip"
                          :aria-pressed="candidate.id === resolvedNodeId"
                          @click="draftNodeId = candidate.id"
                        >
                          <PhCheck v-if="candidate.id === resolvedNodeId" :size="12" weight="bold" aria-hidden="true" />
                          <span>{{ candidateLabels.get(candidate.id) ?? candidate.name }}</span>
                        </button>
                      </div>
                    </div>

                    <div class="ek-timeline-picker__section">
                      <span class="ek-timeline-picker__section-label">{{ t("reactWorkbench.timeline.track.property") }}</span>
                      <p v-if="availableProperties.length === 0" class="ek-timeline-picker__empty">
                        {{ t("reactWorkbench.timeline.add.noAvailableProps") }}
                      </p>
                      <div v-else class="ek-timeline-picker__chips" role="group" :aria-label="t('reactWorkbench.timeline.track.property')">
                        <button
                          v-for="property in supportedProperties"
                          :key="property"
                          type="button"
                          class="ek-timeline-picker__chip"
                          :disabled="!availableProperties.includes(property)"
                          :aria-pressed="availableProperties.includes(property) && property === resolvedProperty"
                          @click="draftProperty = property"
                        >
                          <component :is="propertyIconComponent(property)" :size="13" aria-hidden="true" />
                          <span>{{ propertyLabel(property) }}</span>
                          <span v-if="!availableProperties.includes(property)" class="ek-timeline-picker__added-tag">
                            {{ t("reactWorkbench.timeline.add.propertyAdded") }}
                          </span>
                        </button>
                      </div>
                    </div>

                    <template v-if="availableProperties.length > 0">
                      <p class="ek-timeline-picker__hint">
                        {{ t("reactWorkbench.timeline.add.propertyHint", { endTime: defaultPropertyEndTime }) }}
                      </p>
                      <button
                        type="button"
                        class="ek-timeline__primary-btn ek-timeline-picker__submit"
                        :disabled="!resolvedNodeId || !resolvedProperty"
                        @click="handleAddPropertyTrack"
                      >
                        <PhPlus :size="13" weight="bold" aria-hidden="true" />
                        <span>{{ t("reactWorkbench.timeline.add.propertyConfirm") }}</span>
                      </button>
                    </template>
                  </div>
                </template>

                <div v-else-if="pickerTab === 'motion'" class="ek-timeline-picker__list-wrap">
                  <p v-if="motionCandidates.length === 0" class="ek-timeline-picker__empty">
                    {{ t("reactWorkbench.timeline.add.noMotions") }}
                  </p>
                  <template v-else>
                    <span class="ek-timeline-picker__insert-note">
                      {{ t("reactWorkbench.timeline.add.insertAt", { time: Number(clampedPlayhead.toFixed(1)) }) }}
                    </span>
                    <div class="ek-timeline-picker__list">
                      <button
                        v-for="candidate in motionCandidates"
                        :key="candidate.key"
                        type="button"
                        class="ek-timeline-picker__item"
                        @click="handleAddMotionCandidate(candidate.key)"
                      >
                        <span class="ek-timeline-picker__item-icon ek-timeline-picker__item-icon--motion" aria-hidden="true">
                          <PhSparkle :size="14" weight="fill" />
                        </span>
                        <span class="ek-timeline-picker__item-text">
                          <strong>{{ candidate.nodeName }}</strong>
                          <span>{{ formatMotionKindLabel(candidate.nodeId, candidate.motion) }}</span>
                        </span>
                        <span class="ek-timeline-picker__item-cta">{{ t("reactWorkbench.timeline.add.clickToAdd") }}</span>
                      </button>
                    </div>
                  </template>
                </div>

                <div v-else class="ek-timeline-picker__list-wrap">
                  <p v-if="cameraCandidates.length === 0" class="ek-timeline-picker__empty">
                    {{ t("reactWorkbench.timeline.add.noCameras") }}
                  </p>
                  <template v-else>
                    <span class="ek-timeline-picker__insert-note">
                      {{ t("reactWorkbench.timeline.add.insertAt", { time: Number(clampedPlayhead.toFixed(1)) }) }}
                    </span>
                    <div class="ek-timeline-picker__list">
                      <button
                        v-for="view in cameraCandidates"
                        :key="view.id"
                        type="button"
                        class="ek-timeline-picker__item"
                        @click="handleAddCameraCandidate(view.id)"
                      >
                        <span class="ek-timeline-picker__item-icon ek-timeline-picker__item-icon--camera" aria-hidden="true">
                          <PhCamera :size="14" weight="fill" />
                        </span>
                        <span class="ek-timeline-picker__item-text">
                          <strong>{{ view.name }}</strong>
                          <span>{{ t("reactWorkbench.timeline.action.cameraKind") }}</span>
                        </span>
                        <span class="ek-timeline-picker__item-cta">{{ t("reactWorkbench.timeline.add.clickToAdd") }}</span>
                      </button>
                    </div>
                  </template>
                </div>
              </div>
            </PopoverContent>
          </PopoverRoot>
        </div>
      </div>

      <div v-if="totalItemsCount === 0" class="ek-timeline-starter">
        <span class="ek-timeline-starter__heading">{{ t("reactWorkbench.timeline.starter.title") }}</span>
        <div class="ek-timeline-starter__grid">
          <button type="button" class="ek-timeline-starter__card" @click="openAddPicker('property')">
            <span class="ek-timeline-starter__badge ek-timeline-starter__badge--property" aria-hidden="true">
              <PhSlidersHorizontal :size="16" />
            </span>
            <span class="ek-timeline-starter__copy">
              <strong>{{ t("reactWorkbench.timeline.add.tab.property") }}</strong>
              <span>{{ t("reactWorkbench.timeline.starter.propertyDesc") }}</span>
            </span>
            <span class="ek-timeline-starter__status">
              {{ candidates.length > 0
                ? t("reactWorkbench.timeline.starter.countAvailable", { count: candidates.length })
                : t("reactWorkbench.timeline.starter.needNode") }}
            </span>
          </button>

          <button
            type="button"
            class="ek-timeline-starter__card"
            :data-empty-source="motionCandidates.length === 0 ? 'true' : undefined"
            @click="openAddPicker('motion')"
          >
            <span class="ek-timeline-starter__badge ek-timeline-starter__badge--motion" aria-hidden="true">
              <PhSparkle :size="16" weight="fill" />
            </span>
            <span class="ek-timeline-starter__copy">
              <strong>{{ t("reactWorkbench.timeline.add.tab.motion") }}</strong>
              <span>{{ t("reactWorkbench.timeline.starter.motionDesc") }}</span>
            </span>
            <span class="ek-timeline-starter__status">
              {{ motionCandidates.length > 0
                ? t("reactWorkbench.timeline.starter.countAvailable", { count: motionCandidates.length })
                : t("reactWorkbench.timeline.starter.needMotion") }}
            </span>
          </button>

          <button
            type="button"
            class="ek-timeline-starter__card"
            :data-empty-source="cameraCandidates.length === 0 ? 'true' : undefined"
            @click="openAddPicker('camera')"
          >
            <span class="ek-timeline-starter__badge ek-timeline-starter__badge--camera" aria-hidden="true">
              <PhCamera :size="16" weight="fill" />
            </span>
            <span class="ek-timeline-starter__copy">
              <strong>{{ t("reactWorkbench.timeline.add.tab.camera") }}</strong>
              <span>{{ t("reactWorkbench.timeline.starter.cameraDesc") }}</span>
            </span>
            <span class="ek-timeline-starter__status">
              {{ cameraCandidates.length > 0
                ? t("reactWorkbench.timeline.starter.countAvailable", { count: cameraCandidates.length })
                : t("reactWorkbench.timeline.starter.needCamera") }}
            </span>
          </button>
        </div>
      </div>

      <div v-else class="ek-timeline__canvas">
        <div class="ek-timeline__ruler-row">
          <div class="ek-timeline__ruler-sidebar">
            <span>{{ t("reactWorkbench.timeline.itemsHeader", { count: totalItemsCount }) }}</span>
          </div>
          <div class="ek-timeline__ruler">
            <span
              v-for="tick in rulerTicks"
              :key="tick"
              class="ek-timeline__tick"
              :style="{ left: `${tickLeftPercent(tick)}%` }"
              :data-edge="tickEdge(tick)"
            >
              <span class="ek-timeline__tick-label">{{ formatTickSeconds(tick) }}</span>
            </span>
            <span class="ek-timeline__playhead-cap" :style="{ left: `${playheadPercent}%` }" aria-hidden="true" />
            <input
              type="range"
              class="ek-timeline__ruler-input"
              :aria-label="t('reactWorkbench.timeline.playhead.label')"
              :aria-valuetext="`${clampedPlayhead.toFixed(2)}s / ${effectiveDuration.toFixed(2)}s`"
              :min="0"
              :max="effectiveDuration"
              step="0.05"
              :value="clampedPlayhead"
              @input="onScrubInput"
              @change="onScrubInput"
            />
          </div>
        </div>

        <div class="ek-timeline__rows">
          <div
            v-for="action in actions"
            :key="action.id"
            class="ek-timeline__row"
            :data-selected="selectedActionId === action.id || undefined"
            :data-missing="describeAction(action).missing || undefined"
          >
            <div class="ek-timeline__row-info">
              <span
                :class="[
                  'ek-timeline__row-badge',
                  action.kind === 'camera-transition' ? 'ek-timeline__row-badge--camera' : 'ek-timeline__row-badge--motion'
                ]"
                aria-hidden="true"
              >
                <PhCamera v-if="action.kind === 'camera-transition'" :size="13" weight="fill" />
                <PhSparkle v-else :size="13" weight="fill" />
              </span>
              <div class="ek-timeline__row-text">
                <span class="ek-timeline__row-title">{{ describeAction(action).targetLabel }}</span>
                <span class="ek-timeline__row-sub">{{ describeAction(action).kindLabel }} · {{ formatActionSpan(action) }}</span>
              </div>
              <div class="ek-timeline__row-actions">
                <button
                  type="button"
                  class="ek-timeline__icon-btn ek-timeline__icon-btn--danger"
                  :aria-label="`${t('reactWorkbench.timeline.action.remove')} ${describeAction(action).targetLabel} ${describeAction(action).kindLabel}`"
                  :title="t('reactWorkbench.timeline.action.remove')"
                  @click="handleRemoveAction(action.id)"
                >
                  <PhX :size="13" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div class="ek-timeline__lane">
              <span
                v-for="tick in rulerTicks"
                :key="tick"
                class="ek-timeline__gridline"
                :style="{ left: `${tickLeftPercent(tick)}%` }"
                aria-hidden="true"
              />
              <span class="ek-timeline__playhead-line" :style="{ left: `${playheadPercent}%` }" aria-hidden="true" />
              <button
                type="button"
                :class="[
                  'ek-timeline__action-bar',
                  {
                    'ek-timeline__action-bar--camera': action.kind === 'camera-transition',
                    'ek-timeline__action-bar--continuous': actionBarInfo(action).continuous,
                    'ek-timeline__action-bar--selected': selectedActionId === action.id
                  }
                ]"
                :style="actionBarInfo(action).style"
                :aria-label="t('reactWorkbench.timeline.action.bar', { label: `${describeAction(action).targetLabel} ${describeAction(action).kindLabel}`, time: action.startTimeSeconds })"
                :aria-pressed="selectedActionId === action.id"
                @pointerdown="startActionMoveDrag(action, $event)"
                @click="onActionBarClick(action)"
              >
                <span class="ek-timeline__action-bar-label">{{ describeAction(action).kindLabel }}</span>
                <span
                  class="ek-timeline__action-resize"
                  role="presentation"
                  :title="t('reactWorkbench.timeline.action.resizeHandle', { label: describeAction(action).kindLabel })"
                  @pointerdown.stop="startActionResizeDrag(action, $event)"
                />
              </button>
            </div>
          </div>

          <div
            v-for="track in activeTimeline.tracks"
            :key="track.id"
            class="ek-timeline__row"
            :data-selected="selectedKeyframe?.trackId === track.id || undefined"
            :data-missing="!snapshot.nodes[track.nodeId] || undefined"
          >
            <div class="ek-timeline__row-info">
              <span class="ek-timeline__row-badge ek-timeline__row-badge--property" aria-hidden="true">
                <component :is="propertyIconComponent(track.property)" :size="13" />
              </span>
              <div class="ek-timeline__row-text">
                <span class="ek-timeline__row-title">
                  {{ nodeDisplayName(track.nodeId) }}
                  <span class="ek-timeline__row-prop-chip">{{ propertyLabel(track.property) }}</span>
                </span>
                <span class="ek-timeline__row-sub">
                  <span
                    v-if="track.property === 'color' && evaluatedMap.get(track.id)?.property === 'color'"
                    class="ek-timeline__color-dot"
                    :style="{ backgroundColor: String(evaluatedMap.get(track.id)?.value) }"
                    aria-hidden="true"
                  />
                  {{ formatTimelineEvaluatedValue(evaluatedMap.get(track.id)) }}
                </span>
              </div>
              <div class="ek-timeline__row-actions">
                <button
                  type="button"
                  class="ek-timeline__icon-btn"
                  :aria-label="`${t('reactWorkbench.timeline.keyframe.add')} ${nodeDisplayName(track.nodeId)} ${propertyLabel(track.property)}`"
                  :title="t('reactWorkbench.timeline.track.addPointAt', { time: Number(clampedPlayhead.toFixed(1)) })"
                  @click="handleAddKeyframe(track.id)"
                >
                  <PhPlus :size="13" weight="bold" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  class="ek-timeline__icon-btn ek-timeline__icon-btn--danger"
                  :aria-label="`${t('reactWorkbench.timeline.track.remove')} ${nodeDisplayName(track.nodeId)} ${propertyLabel(track.property)}`"
                  :title="t('reactWorkbench.timeline.track.remove')"
                  @click="handleRemoveTrack(track.id)"
                >
                  <PhX :size="13" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              class="ek-timeline__lane ek-timeline__lane--property"
              @dblclick="handleLaneDoubleClick(track, $event)"
            >
              <span
                v-for="tick in rulerTicks"
                :key="tick"
                class="ek-timeline__gridline"
                :style="{ left: `${tickLeftPercent(tick)}%` }"
                aria-hidden="true"
              />
              <span class="ek-timeline__playhead-line" :style="{ left: `${playheadPercent}%` }" aria-hidden="true" />
              <span
                v-if="getTrackSpanStyle(track)"
                :class="['ek-timeline__track-span', { 'ek-timeline__track-span--color': track.property === 'color' }]"
                :style="getTrackSpanStyle(track)!"
                aria-hidden="true"
              />
              <button
                v-for="kf in track.keyframes"
                :key="kf.id"
                type="button"
                :class="['ek-timeline__marker', { 'ek-timeline__marker--selected': isMarkerSelected(track.id, kf.id) }]"
                :style="{ left: `${markerLeftPercent(track.id, kf.id, kf.timeSeconds)}%` }"
                :title="`${nodeDisplayName(track.nodeId)} ${propertyLabel(track.property)} · ${formatShortSeconds(getDisplayedKeyframeTime(track.id, kf.id, kf.timeSeconds))}`"
                :aria-label="t('reactWorkbench.timeline.keyframe.marker', { node: nodeDisplayName(track.nodeId), property: propertyLabel(track.property), time: kf.timeSeconds })"
                :aria-pressed="isMarkerSelected(track.id, kf.id)"
                @pointerdown="startKeyframeDrag(track.id, kf.id, kf.timeSeconds, $event)"
                @click="onMarkerClick(track.id, kf.id, kf.timeSeconds)"
              >
                <span
                  class="ek-timeline__marker-diamond"
                  :style="track.property === 'color' && typeof kf.value === 'string' ? { backgroundColor: kf.value } : undefined"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="activeAction" class="ek-timeline__inspector">
        <span class="ek-timeline__inspector-badge">
          {{ `${describeAction(activeAction).targetLabel} · ${describeAction(activeAction).kindLabel}` }}
        </span>
        <label class="ek-timeline__inline-field">
          <span>{{ t("reactWorkbench.timeline.action.start") }}</span>
          <InspectorNumberInput
            :key="`${activeAction.id}:start`"
            :aria-label="t('reactWorkbench.timeline.action.start')"
            :value="activeAction.startTimeSeconds"
            min="0"
            step="0.1"
            :on-commit="handleCommitActionStart"
          />
        </label>
        <template v-if="activeAction.kind === 'camera-transition'">
          <label class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.action.duration") }}</span>
            <InspectorNumberInput
              :key="`${activeAction.id}:duration`"
              :aria-label="t('reactWorkbench.timeline.action.duration')"
              :value="activeAction.durationSeconds"
              min="0.1"
              step="0.1"
              :on-commit="handleCommitActionDuration"
            />
          </label>
          <label class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.action.easing") }}</span>
            <InspectorSelect
              :aria-label="t('reactWorkbench.timeline.action.easing')"
              :value="activeAction.easing"
              :i18n="i18n"
              :options="NODE_MOTION_EASINGS.map((easing) => ({ value: easing, label: t(`inspector.option.motion.easing.${easing}.label`) }))"
              :on-commit="handleCommitActionEasing"
            />
          </label>
        </template>
        <label v-else class="ek-timeline__inline-field">
          <span>{{ t("reactWorkbench.timeline.action.duration") }}</span>
          <InspectorNumberInput
            :key="`${activeAction.id}:duration`"
            :aria-label="t('reactWorkbench.timeline.action.duration')"
            :placeholder="t('reactWorkbench.timeline.action.durationAuto')"
            :value="activeAction.durationSeconds ?? ''"
            min="0.1"
            step="0.1"
            :on-commit="handleCommitActionDuration"
          />
        </label>
        <button type="button" class="ek-timeline__delete-btn" @click="handleRemoveAction(activeAction.id)">
          <PhTrash :size="13" aria-hidden="true" />
          <span>{{ t("reactWorkbench.timeline.action.delete") }}</span>
        </button>
      </div>

      <div v-else-if="activeTrack && activeKeyframe" class="ek-timeline__inspector-wrap">
        <p v-if="seededTrackId === activeTrack.id" class="ek-timeline__seeded-tip">
          {{ t("reactWorkbench.timeline.hint.seeded") }}
        </p>
        <div class="ek-timeline__inspector">
          <span class="ek-timeline__inspector-badge">
            <component :is="propertyIconComponent(activeTrack.property)" :size="13" aria-hidden="true" />
            <span>{{ `${nodeDisplayName(activeTrack.nodeId)} · ${propertyLabel(activeTrack.property)}` }}</span>
          </span>

          <div class="ek-timeline__point-pills" role="group" :aria-label="t('reactWorkbench.timeline.keyframe.points')">
            <button
              v-for="kf in activeTrack.keyframes"
              :key="kf.id"
              type="button"
              :class="['ek-timeline__point-pill', { 'ek-timeline__point-pill--active': kf.id === activeKeyframe.id }]"
              :aria-pressed="kf.id === activeKeyframe.id"
              @click="handleSelectMarker(activeTrack.id, kf.id, kf.timeSeconds)"
            >
              {{ formatShortSeconds(kf.timeSeconds) }}
            </button>
            <button
              type="button"
              class="ek-timeline__point-pill ek-timeline__point-pill--add"
              :title="t('reactWorkbench.timeline.track.addPointAt', { time: Number(clampedPlayhead.toFixed(1)) })"
              @click="handleAddKeyframe(activeTrack.id)"
            >
              <PhPlus :size="11" weight="bold" aria-hidden="true" />
              <span>{{ t("reactWorkbench.timeline.keyframe.addShort") }}</span>
            </button>
          </div>

          <label class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.keyframe.time") }}</span>
            <InspectorNumberInput
              :key="`${activeTrack.id}:${activeKeyframe.id}:time`"
              :aria-label="t('reactWorkbench.timeline.keyframe.time')"
              :value="activeKeyframe.timeSeconds"
              min="0"
              step="0.1"
              :on-commit="handleCommitKeyframeTime"
            />
          </label>

          <label v-if="activeTrack.property === 'color'" class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.keyframe.color") }}</span>
            <span class="ek-timeline__color-picker">
              <input
                type="color"
                :aria-label="t('reactWorkbench.timeline.keyframe.color')"
                :value="typeof activeKeyframe.value === 'string' ? activeKeyframe.value : '#ffffff'"
                @input="onColorInput"
                @change="onColorInput"
              />
              <span class="ek-timeline__color-hex">
                {{ typeof activeKeyframe.value === "string" ? activeKeyframe.value : "#ffffff" }}
              </span>
            </span>
          </label>
          <label v-else-if="activeTrack.property === 'opacity'" class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.keyframe.opacity") }}</span>
            <input
              type="range"
              class="ek-timeline__opacity-slider"
              :aria-label="t('reactWorkbench.timeline.keyframe.opacitySlider')"
              min="0"
              max="1"
              step="0.05"
              :value="typeof activeKeyframe.value === 'number' ? activeKeyframe.value : 1"
              @input="onOpacitySliderInput"
              @change="onOpacitySliderInput"
            />
            <InspectorNumberInput
              :key="`${activeTrack.id}:${activeKeyframe.id}:opacity`"
              :aria-label="t('reactWorkbench.timeline.keyframe.opacity')"
              :value="typeof activeKeyframe.value === 'number' ? activeKeyframe.value : 1"
              min="0"
              max="1"
              step="0.05"
              :on-commit="handleCommitKeyframeOpacity"
            />
          </label>
          <template v-else>
            <label v-for="axisIndex in ([0, 1, 2] as const)" :key="axisIndex" class="ek-timeline__inline-field">
              <span>{{ ['X', 'Y', 'Z'][axisIndex] }}{{ activeTrack.property === 'rotation' ? '°' : '' }}</span>
              <InspectorNumberInput
                :key="`${activeTrack.id}:${activeKeyframe.id}:axis:${axisIndex}`"
                :aria-label="t(VECTOR_AXIS_KEYS[axisIndex])"
                :value="Array.isArray(activeKeyframe.value) ? activeKeyframe.value[axisIndex] : 0"
                :step="activeTrack.property === 'rotation' ? '1' : '0.1'"
                :on-commit="(raw) => handleCommitKeyframeAxis(axisIndex, raw)"
              />
            </label>
          </template>

          <label class="ek-timeline__inline-field">
            <span>{{ t("reactWorkbench.timeline.keyframe.easing") }}</span>
            <InspectorSelect
              :aria-label="t('reactWorkbench.timeline.keyframe.easing')"
              :value="activeKeyframe.easing ?? 'linear'"
              :i18n="i18n"
              :options="NODE_MOTION_EASINGS.map((easing) => ({ value: easing, label: t(`inspector.option.motion.easing.${easing}.label`) }))"
              :on-commit="handleCommitKeyframeEasing"
            />
          </label>

          <button type="button" class="ek-timeline__delete-btn" @click="handleDeleteKeyframe">
            <PhTrash :size="13" aria-hidden="true" />
            <span>{{ t("reactWorkbench.timeline.keyframe.delete") }}</span>
          </button>
        </div>
      </div>

      <p v-else-if="totalItemsCount > 0" class="ek-timeline__idle-hint">
        {{ t("reactWorkbench.timeline.hint.idle") }}
      </p>

      <p v-if="invalidKey" :id="errorId" class="ek-timeline__error" role="alert">
        {{ t(invalidKey) }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, toRaw, useId, watchEffect, type CSSProperties } from "vue";
import { PopoverRoot, PopoverTrigger } from "reka-ui";
import {
  PhArrowClockwise,
  PhArrowsOutCardinal,
  PhCamera,
  PhCheck,
  PhCornersOut,
  PhDropHalf,
  PhFilmSlate,
  PhPalette,
  PhPause,
  PhPencilSimple,
  PhPlay,
  PhPlus,
  PhSlidersHorizontal,
  PhSparkle,
  PhStop,
  PhTrash,
  PhX
} from "@phosphor-icons/vue";
import {
  addOrUpdateTimelineKeyframeAtTime,
  addTimelineCameraTransitionAction,
  addTimelineNodeMotionAction,
  addTimelinePropertyTrackWithDefaults,
  createDefaultSceneTimeline,
  evaluateTimelineAtTime,
  formatTimelineActionMotionRef,
  formatTimelineEvaluatedValue,
  getAvailableTimelinePropertiesForNode,
  getSceneTimelines,
  getSupportedTimelineProperties,
  getTimelineActionNodeMotionCandidates,
  getTimelineActions,
  getTimelineCameraViewCandidates,
  getTimelineEffectiveDurationSeconds,
  getTimelineRulerTicks,
  getTimelineTrackNodeCandidates,
  moveTimelineActionStartTime,
  moveTimelineKeyframeTime,
  NODE_MOTION_EASINGS,
  removeSceneTimeline,
  removeTimelineAction,
  removeTimelineKeyframe,
  removeTimelineTrack,
  resizeTimelineActionDuration,
  resolveNodeUvMaterialSlot,
  resolveTimelineActionNaturalDurationSeconds,
  resolveTimelineCameraActionView,
  resolveTimelineNodeMotionAction,
  snapTimelineTime,
  updateTimelineActionDuration,
  updateTimelineActionStartTime,
  updateTimelineCameraActionEasing,
  updateTimelineDuration,
  updateTimelineKeyframeColor,
  updateTimelineKeyframeEasing,
  updateTimelineKeyframeOpacity,
  updateTimelineKeyframeTime,
  updateTimelineKeyframeVectorAxis,
  updateTimelineName,
  updateTimelineTrigger,
  type Editor,
  type EditorRuntime,
  type RuntimeTimelinePreviewState,
  type SceneSnapshot,
  type SceneTimeline,
  type TimelineAction,
  type TimelineKeyframeProperty,
  type TimelinePropertyTrack,
  type TriggerableNodeMotion
} from "@ek-aiot/3d-editor-core";
import InspectorNumberInput from "./InspectorNumberInput.vue";
import InspectorSelect from "./InspectorSelect.vue";
import PopoverContent from "./ui/PopoverContent.vue";
import { getPortalTheme } from "./ui/utils";
import type { InspectorI18n } from "./inspector-i18n";

type PickerTab = "property" | "motion" | "camera";

type DragPreview =
  | { kind: "action-move"; actionId: string; startTimeSeconds: number }
  | { kind: "action-resize"; actionId: string; durationSeconds: number }
  | { kind: "keyframe-move"; trackId: string; keyframeId: string; timeSeconds: number };

const VECTOR_AXIS_KEYS = [
  "reactWorkbench.timeline.keyframe.axisX",
  "reactWorkbench.timeline.keyframe.axisY",
  "reactWorkbench.timeline.keyframe.axisZ"
] as const;

const props = defineProps<{
  editor: Editor;
  snapshot: SceneSnapshot;
  runtime: EditorRuntime | null;
  i18n: InspectorI18n;
}>();

const rawEditor = toRaw(props.editor);
const errorId = useId();
type TimelineMessageKey = Parameters<InspectorI18n["t"]>[0];
const t = (key: TimelineMessageKey, values?: Record<string, string | number>) => props.i18n.t(key, values);

const timelines = computed(() => getSceneTimelines(props.snapshot));
const selectedTimelineId = ref<string | null>(timelines.value[0]?.id ?? null);
const activeTimeline = computed(() => timelines.value.find((entry) => entry.id === selectedTimelineId.value) ?? timelines.value[0] ?? null);

const previewState = ref<RuntimeTimelinePreviewState | null>(null);
const playheadSeconds = ref(0);
const selectedKeyframe = ref<{ trackId: string; keyframeId: string } | null>(null);
const selectedActionId = ref<string | null>(null);
const seededTrackId = ref<string | null>(null);

const renaming = ref(false);
const renameDraft = ref("");
const renameInputRef = ref<HTMLInputElement | null>(null);

const addOpen = ref(false);
const pickerTab = ref<PickerTab>("property");
const pickerTheme = ref<CSSProperties>({});
const addTriggerRef = ref<HTMLButtonElement | null>(null);

const draftNodeId = ref("");
const draftProperty = ref<TimelineKeyframeProperty>("position");
const dragPreview = ref<DragPreview | null>(null);
let suppressClick = false;
let cleanupActiveDrag: (() => void) | null = null;
const invalidKey = ref<TimelineMessageKey | null>(null);

watchEffect((onCleanup) => {
  const runtime = props.runtime;
  function sync() {
    const state = runtime?.getTimelinePreviewState?.() ?? null;
    previewState.value = state;
    if (state && activeTimeline.value && state.timelineId === activeTimeline.value.id) {
      playheadSeconds.value = state.timeSeconds;
    }
  }
  sync();
  const unsubscribe = runtime?.subscribeTimelinePreview?.(sync);
  if (unsubscribe) onCleanup(unsubscribe);
});

onBeforeUnmount(() => {
  cleanupActiveDrag?.();
  cleanupActiveDrag = null;
  props.runtime?.stopTimelinePreview?.();
});

const candidates = computed(() => getTimelineTrackNodeCandidates(props.snapshot));
const candidateLabels = computed(() => {
  const counts = new Map<string, number>();
  for (const candidate of candidates.value) {
    counts.set(candidate.name, (counts.get(candidate.name) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const map = new Map<string, string>();
  for (const candidate of candidates.value) {
    if ((counts.get(candidate.name) ?? 0) > 1) {
      const idx = (seen.get(candidate.name) ?? 0) + 1;
      seen.set(candidate.name, idx);
      map.set(candidate.id, `${candidate.name} (${idx})`);
    } else {
      map.set(candidate.id, candidate.name);
    }
  }
  return map;
});
const resolvedNodeId = computed(() => {
  if (draftNodeId.value && candidates.value.some((candidate) => candidate.id === draftNodeId.value)) {
    return draftNodeId.value;
  }
  const selectedId = props.snapshot.selection.nodeId;
  if (selectedId && candidates.value.some((candidate) => candidate.id === selectedId)) {
    return selectedId;
  }
  return candidates.value[0]?.id ?? "";
});

const supportedProperties = computed(() => {
  if (!resolvedNodeId.value) return [];
  return getSupportedTimelineProperties(props.snapshot.nodes[resolvedNodeId.value]);
});

const availableProperties = computed(() => {
  if (!activeTimeline.value || !resolvedNodeId.value) return [];
  return getAvailableTimelinePropertiesForNode(props.snapshot, activeTimeline.value, resolvedNodeId.value);
});

const resolvedProperty = computed<TimelineKeyframeProperty | "">(() => (
  availableProperties.value.includes(draftProperty.value)
    ? draftProperty.value
    : (availableProperties.value[0] ?? "")
));

const motionCandidates = computed(() => getTimelineActionNodeMotionCandidates(props.snapshot));
const cameraCandidates = computed(() => getTimelineCameraViewCandidates(props.snapshot));

const effectiveDuration = computed(() => activeTimeline.value ? getTimelineEffectiveDurationSeconds(activeTimeline.value, props.snapshot) : 5);
const clampedPlayhead = computed(() => Math.min(Math.max(playheadSeconds.value, 0), effectiveDuration.value));
const playheadPercent = computed(() => effectiveDuration.value > 0 ? (clampedPlayhead.value / effectiveDuration.value) * 100 : 0);
const rulerTicks = computed(() => getTimelineRulerTicks(effectiveDuration.value));
const evaluatedMap = computed(() => (
  activeTimeline.value ? evaluateTimelineAtTime(activeTimeline.value, clampedPlayhead.value) : new Map()
));

const actions = computed(() => activeTimeline.value ? getTimelineActions(activeTimeline.value) : []);
const totalItemsCount = computed(() => (activeTimeline.value?.tracks.length ?? 0) + actions.value.length);
const activeTrack = computed(() => (
  activeTimeline.value && selectedKeyframe.value
    ? activeTimeline.value.tracks.find((track) => track.id === selectedKeyframe.value!.trackId) ?? null
    : null
));
const activeKeyframe = computed(() => (
  activeTrack.value && selectedKeyframe.value
    ? activeTrack.value.keyframes.find((kf) => kf.id === selectedKeyframe.value!.keyframeId) ?? null
    : null
));
const activeAction = computed(() => (
  activeTimeline.value && selectedActionId.value
    ? actions.value.find((entry) => entry.id === selectedActionId.value) ?? null
    : null
));

const triggerMode = computed(() => activeTimeline.value?.trigger?.kind ?? "none");
const triggerTargetNodeId = computed(() => (
  activeTimeline.value?.trigger?.kind === "click"
    ? (activeTimeline.value.trigger.targetNodeId ?? candidates.value[0]?.id ?? "")
    : ""
));

const isPreviewActive = computed(() => Boolean(previewState.value && activeTimeline.value && previewState.value.timelineId === activeTimeline.value.id));
const isPlaying = computed(() => Boolean(isPreviewActive.value && previewState.value?.playing));
const defaultPropertyEndTime = computed(() => (
  activeTimeline.value
    ? (clampedPlayhead.value > 0.05 ? Number(clampedPlayhead.value.toFixed(1)) : Number(Math.min(2, activeTimeline.value.durationSeconds).toFixed(1)))
    : 2
));

function propertyIconComponent(property: TimelineKeyframeProperty) {
  switch (property) {
    case "position": return PhArrowsOutCardinal;
    case "rotation": return PhArrowClockwise;
    case "scale": return PhCornersOut;
    case "color": return PhPalette;
    case "opacity": return PhDropHalf;
  }
}

function formatTickSeconds(seconds: number): string {
  if (Number.isInteger(seconds)) return `${seconds}s`;
  return `${Number(seconds.toFixed(2))}s`;
}

function formatShortSeconds(seconds: number): string {
  return `${Number(seconds.toFixed(1))}s`;
}

function tickLeftPercent(tick: number): number {
  return effectiveDuration.value > 0 ? (tick / effectiveDuration.value) * 100 : 0;
}

function tickEdge(tick: number): "start" | "end" | undefined {
  const left = tickLeftPercent(tick);
  if (left <= 1) return "start";
  if (left >= 99) return "end";
  return undefined;
}

function saveTimelines(next: readonly SceneTimeline[]): boolean {
  const result = rawEditor.dispatch({ type: "set-timelines", timelines: next });
  if (result.ok) {
    invalidKey.value = null;
  }
  return result.ok;
}

function openAddPicker(tab?: PickerTab): void {
  if (tab) pickerTab.value = tab;
  pickerTheme.value = getPortalTheme(addTriggerRef.value);
  addOpen.value = true;
}

function handleAddOpenChange(nextOpen: boolean): void {
  if (nextOpen) {
    pickerTheme.value = getPortalTheme(addTriggerRef.value);
  }
  addOpen.value = nextOpen;
}

function selectTimeline(value: string): boolean {
  props.runtime?.stopTimelinePreview?.();
  selectedTimelineId.value = value;
  selectedKeyframe.value = null;
  selectedActionId.value = null;
  seededTrackId.value = null;
  playheadSeconds.value = 0;
  return true;
}

function handleCreateTimeline(): void {
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const created = createDefaultSceneTimeline(latest);
  if (saveTimelines([...latest, created])) {
    selectedTimelineId.value = created.id;
    selectedKeyframe.value = null;
    selectedActionId.value = null;
    seededTrackId.value = null;
    renaming.value = false;
    playheadSeconds.value = 0;
  }
}

function handleDeleteTimeline(): void {
  if (!activeTimeline.value) return;
  props.runtime?.stopTimelinePreview?.();
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = removeSceneTimeline(latest, activeTimeline.value.id);
  if (saveTimelines(next)) {
    selectedTimelineId.value = next[0]?.id ?? null;
    selectedKeyframe.value = null;
    selectedActionId.value = null;
    seededTrackId.value = null;
    renaming.value = false;
    playheadSeconds.value = 0;
  }
}

function handleStartRename(): void {
  if (!activeTimeline.value) return;
  renameDraft.value = activeTimeline.value.name;
  renaming.value = true;
  void nextTick(() => {
    renameInputRef.value?.focus();
    renameInputRef.value?.select();
  });
}

function handleCommitRename(): void {
  if (!activeTimeline.value) {
    renaming.value = false;
    return;
  }
  const trimmed = renameDraft.value.trim();
  if (trimmed.length === 0) {
    invalidKey.value = "reactWorkbench.timeline.invalid.name";
    renaming.value = false;
    return;
  }
  if (trimmed !== activeTimeline.value.name) {
    const latest = getSceneTimelines(rawEditor.getSnapshot());
    const next = updateTimelineName(latest, activeTimeline.value.id, trimmed);
    if (next) saveTimelines(next);
  }
  renaming.value = false;
}

function handleDurationCommit(rawValue: string): boolean {
  if (!activeTimeline.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineDuration(latest, activeTimeline.value.id, rawValue);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.duration";
    return false;
  }
  return saveTimelines(next);
}

function handleTriggerModeChange(mode: string): boolean {
  if (!activeTimeline.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  if (mode === "none") {
    const next = updateTimelineTrigger(latest, activeTimeline.value.id, undefined);
    return next ? saveTimelines(next) : false;
  }
  if (mode === "scene-load") {
    const next = updateTimelineTrigger(latest, activeTimeline.value.id, { kind: "scene-load" });
    return next ? saveTimelines(next) : false;
  }
  const targetNodeId = activeTimeline.value.trigger?.kind === "click" && activeTimeline.value.trigger.targetNodeId
    ? activeTimeline.value.trigger.targetNodeId
    : (candidates.value[0]?.id ?? undefined);
  const next = updateTimelineTrigger(
    latest,
    activeTimeline.value.id,
    targetNodeId ? { kind: "click", targetNodeId } : { kind: "click" }
  );
  return next ? saveTimelines(next) : false;
}

function handleTriggerTargetChange(targetNodeId: string): boolean {
  if (!activeTimeline.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineTrigger(latest, activeTimeline.value.id, { kind: "click", targetNodeId });
  return next ? saveTimelines(next) : false;
}

function handleScrub(nextTime: number): void {
  if (!activeTimeline.value || !Number.isFinite(nextTime)) return;
  const clamped = Math.min(Math.max(nextTime, 0), effectiveDuration.value);
  playheadSeconds.value = clamped;
  props.runtime?.seekTimelinePreview?.(activeTimeline.value.id, clamped);
}

function onScrubInput(event: Event): void {
  handleScrub(Number((event.target as HTMLInputElement).value));
}

function handlePlayPause(): void {
  if (!activeTimeline.value || !props.runtime) return;
  if (isPlaying.value) {
    props.runtime.pauseTimelinePreview?.();
  } else {
    const startFrom = clampedPlayhead.value >= effectiveDuration.value ? 0 : clampedPlayhead.value;
    props.runtime.startTimelinePreview?.(activeTimeline.value.id, startFrom);
  }
}

function handleStopPreview(): void {
  props.runtime?.stopTimelinePreview?.();
  playheadSeconds.value = 0;
}

function handleAddPropertyTrack(): void {
  if (!activeTimeline.value || !resolvedNodeId.value || !resolvedProperty.value) return;
  const latestSnap = rawEditor.getSnapshot();
  const latest = getSceneTimelines(latestSnap);
  const endTime = defaultPropertyEndTime.value;
  const added = addTimelinePropertyTrackWithDefaults(
    latest,
    activeTimeline.value.id,
    latestSnap,
    resolvedNodeId.value,
    resolvedProperty.value,
    { runtime: props.runtime, endTimeSeconds: endTime }
  );
  if (!added) return;
  if (saveTimelines(added.timelines)) {
    selectedActionId.value = null;
    selectedKeyframe.value = { trackId: added.trackId, keyframeId: added.endKeyframeId };
    seededTrackId.value = added.trackId;
    playheadSeconds.value = endTime;
    addOpen.value = false;
  }
}

function handleRemoveTrack(trackId: string): void {
  if (!activeTimeline.value) return;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = removeTimelineTrack(latest, activeTimeline.value.id, trackId);
  if (saveTimelines(next)) {
    if (selectedKeyframe.value?.trackId === trackId) selectedKeyframe.value = null;
    if (seededTrackId.value === trackId) seededTrackId.value = null;
  }
}

function handleAddKeyframe(trackId: string, explicitTimeSeconds?: number): void {
  if (!activeTimeline.value) return;
  const timeSeconds = explicitTimeSeconds ?? clampedPlayhead.value;
  const latestSnap = rawEditor.getSnapshot();
  const latest = getSceneTimelines(latestSnap);
  const added = addOrUpdateTimelineKeyframeAtTime(
    latest,
    activeTimeline.value.id,
    trackId,
    timeSeconds,
    latestSnap,
    props.runtime
  );
  if (!added) return;
  if (saveTimelines(added.timelines)) {
    selectedActionId.value = null;
    seededTrackId.value = null;
    selectedKeyframe.value = { trackId, keyframeId: added.keyframeId };
    playheadSeconds.value = timeSeconds;
  }
}

function handleLaneDoubleClick(track: TimelinePropertyTrack, event: MouseEvent): void {
  if ((event.target as HTMLElement).closest(".ek-timeline__marker")) return;
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
  const snapped = snapTimelineTime(ratio * effectiveDuration.value, effectiveDuration.value, 0.1);
  handleAddKeyframe(track.id, snapped);
}

function handleSelectMarker(trackId: string, keyframeId: string, timeSeconds: number): void {
  selectedActionId.value = null;
  if (seededTrackId.value !== trackId) seededTrackId.value = null;
  selectedKeyframe.value = { trackId, keyframeId };
  handleScrub(timeSeconds);
}

function onMarkerClick(trackId: string, keyframeId: string, timeSeconds: number): void {
  if (suppressClick) return;
  handleSelectMarker(trackId, keyframeId, timeSeconds);
}

function handleAddMotionCandidate(candidateKey: string): void {
  if (!activeTimeline.value) return;
  const candidate = motionCandidates.value.find((entry) => entry.key === candidateKey);
  if (!candidate) return;
  const latestSnap = rawEditor.getSnapshot();
  const latest = getSceneTimelines(latestSnap);
  const added = addTimelineNodeMotionAction(
    latest,
    activeTimeline.value.id,
    latestSnap,
    candidate.nodeId,
    candidate.motionId ?? candidate.motionIndex,
    clampedPlayhead.value
  );
  if (!added) return;
  if (saveTimelines(added.timelines)) {
    selectedKeyframe.value = null;
    seededTrackId.value = null;
    selectedActionId.value = added.actionId;
    addOpen.value = false;
  }
}

function handleAddCameraCandidate(cameraViewId: string): void {
  if (!activeTimeline.value) return;
  const latestSnap = rawEditor.getSnapshot();
  const latest = getSceneTimelines(latestSnap);
  const added = addTimelineCameraTransitionAction(
    latest,
    activeTimeline.value.id,
    latestSnap,
    cameraViewId,
    clampedPlayhead.value
  );
  if (!added) return;
  if (saveTimelines(added.timelines)) {
    selectedKeyframe.value = null;
    seededTrackId.value = null;
    selectedActionId.value = added.actionId;
    addOpen.value = false;
  }
}

function handleRemoveAction(actionId: string): void {
  if (!activeTimeline.value) return;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = removeTimelineAction(latest, activeTimeline.value.id, actionId);
  if (saveTimelines(next) && selectedActionId.value === actionId) {
    selectedActionId.value = null;
  }
}

function handleSelectAction(action: TimelineAction): void {
  selectedKeyframe.value = null;
  seededTrackId.value = null;
  selectedActionId.value = action.id;
  handleScrub(action.startTimeSeconds);
}

function onActionBarClick(action: TimelineAction): void {
  if (suppressClick) return;
  handleSelectAction(action);
}

function startActionMoveDrag(action: TimelineAction, event: PointerEvent): void {
  if (event.button !== 0 || !activeTimeline.value) return;
  if ((event.target as HTMLElement).closest(".ek-timeline__action-resize")) return;
  const lane = (event.currentTarget as HTMLElement).closest(".ek-timeline__lane");
  const laneWidth = lane?.getBoundingClientRect().width ?? 0;
  if (laneWidth <= 0) return;

  const timelineId = activeTimeline.value.id;
  const durationAtStart = effectiveDuration.value;
  const startClientX = event.clientX;
  const initialStart = action.startTimeSeconds;
  let latestStart = initialStart;
  let moved = false;

  const handleMove = (moveEvent: PointerEvent) => {
    const deltaPx = moveEvent.clientX - startClientX;
    if (!moved && Math.abs(deltaPx) <= 3) return;
    moved = true;
    const deltaSeconds = (deltaPx / laneWidth) * durationAtStart;
    latestStart = snapTimelineTime(initialStart + deltaSeconds, durationAtStart, 0.1);
    dragPreview.value = { kind: "action-move", actionId: action.id, startTimeSeconds: latestStart };
  };

  const cleanup = () => {
    window.removeEventListener("pointermove", handleMove);
    window.removeEventListener("pointerup", handleUp);
    window.removeEventListener("pointercancel", handleUp);
    cleanupActiveDrag = null;
  };

  const handleUp = () => {
    cleanup();
    dragPreview.value = null;
    if (moved) {
      suppressClick = true;
      window.setTimeout(() => { suppressClick = false; }, 0);
      const latestSnap = rawEditor.getSnapshot();
      const latest = getSceneTimelines(latestSnap);
      const next = moveTimelineActionStartTime(latest, timelineId, action.id, latestStart, latestSnap);
      if (next && saveTimelines(next)) {
        selectedKeyframe.value = null;
        selectedActionId.value = action.id;
        playheadSeconds.value = latestStart;
      }
    }
  };

  cleanupActiveDrag?.();
  cleanupActiveDrag = cleanup;
  window.addEventListener("pointermove", handleMove);
  window.addEventListener("pointerup", handleUp);
  window.addEventListener("pointercancel", handleUp);
}

function startActionResizeDrag(action: TimelineAction, event: PointerEvent): void {
  if (event.button !== 0 || !activeTimeline.value) return;
  const lane = (event.currentTarget as HTMLElement).closest(".ek-timeline__lane");
  const laneWidth = lane?.getBoundingClientRect().width ?? 0;
  if (laneWidth <= 0) return;

  const timelineId = activeTimeline.value.id;
  const durationAtStart = effectiveDuration.value;
  const startClientX = event.clientX;
  const natural = action.durationSeconds ?? resolveTimelineActionNaturalDurationSeconds(action, props.snapshot) ?? Math.max(0.5, durationAtStart - action.startTimeSeconds);
  const initialDuration = Math.max(0.1, natural);
  let latestDuration = initialDuration;
  let moved = false;

  const handleMove = (moveEvent: PointerEvent) => {
    const deltaPx = moveEvent.clientX - startClientX;
    if (!moved && Math.abs(deltaPx) <= 3) return;
    moved = true;
    const deltaSeconds = (deltaPx / laneWidth) * durationAtStart;
    latestDuration = Math.max(0.1, snapTimelineTime(initialDuration + deltaSeconds, Math.max(durationAtStart * 2, initialDuration + 10), 0.1));
    dragPreview.value = { kind: "action-resize", actionId: action.id, durationSeconds: latestDuration };
  };

  const cleanup = () => {
    window.removeEventListener("pointermove", handleMove);
    window.removeEventListener("pointerup", handleUp);
    window.removeEventListener("pointercancel", handleUp);
    cleanupActiveDrag = null;
  };

  const handleUp = () => {
    cleanup();
    dragPreview.value = null;
    if (moved) {
      suppressClick = true;
      window.setTimeout(() => { suppressClick = false; }, 0);
      const latest = getSceneTimelines(rawEditor.getSnapshot());
      const next = resizeTimelineActionDuration(latest, timelineId, action.id, latestDuration);
      if (next && saveTimelines(next)) {
        selectedKeyframe.value = null;
        selectedActionId.value = action.id;
      }
    }
  };

  cleanupActiveDrag?.();
  cleanupActiveDrag = cleanup;
  window.addEventListener("pointermove", handleMove);
  window.addEventListener("pointerup", handleUp);
  window.addEventListener("pointercancel", handleUp);
}

function startKeyframeDrag(trackId: string, keyframeId: string, initialTime: number, event: PointerEvent): void {
  if (event.button !== 0 || !activeTimeline.value) return;
  const lane = (event.currentTarget as HTMLElement).closest(".ek-timeline__lane");
  const laneWidth = lane?.getBoundingClientRect().width ?? 0;
  if (laneWidth <= 0) return;

  const timelineId = activeTimeline.value.id;
  const durationAtStart = effectiveDuration.value;
  const startClientX = event.clientX;
  let latestTime = initialTime;
  let moved = false;

  const handleMove = (moveEvent: PointerEvent) => {
    const deltaPx = moveEvent.clientX - startClientX;
    if (!moved && Math.abs(deltaPx) <= 3) return;
    moved = true;
    const deltaSeconds = (deltaPx / laneWidth) * durationAtStart;
    latestTime = snapTimelineTime(initialTime + deltaSeconds, durationAtStart, 0.1);
    dragPreview.value = { kind: "keyframe-move", trackId, keyframeId, timeSeconds: latestTime };
  };

  const cleanup = () => {
    window.removeEventListener("pointermove", handleMove);
    window.removeEventListener("pointerup", handleUp);
    window.removeEventListener("pointercancel", handleUp);
    cleanupActiveDrag = null;
  };

  const handleUp = () => {
    cleanup();
    dragPreview.value = null;
    if (moved) {
      suppressClick = true;
      window.setTimeout(() => { suppressClick = false; }, 0);
      const latest = getSceneTimelines(rawEditor.getSnapshot());
      const next = moveTimelineKeyframeTime(latest, timelineId, trackId, keyframeId, latestTime);
      if (!next) {
        invalidKey.value = "reactWorkbench.timeline.invalid.time";
        return;
      }
      if (saveTimelines(next)) {
        selectedActionId.value = null;
        selectedKeyframe.value = { trackId, keyframeId };
        playheadSeconds.value = latestTime;
      }
    }
  };

  cleanupActiveDrag?.();
  cleanupActiveDrag = cleanup;
  window.addEventListener("pointermove", handleMove);
  window.addEventListener("pointerup", handleUp);
  window.addEventListener("pointercancel", handleUp);
}

function handleCommitActionStart(rawValue: string): boolean {
  if (!activeTimeline.value || !activeAction.value) return false;
  const latestSnap = rawEditor.getSnapshot();
  const latest = getSceneTimelines(latestSnap);
  const next = updateTimelineActionStartTime(latest, activeTimeline.value.id, activeAction.value.id, rawValue, latestSnap);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.actionStart";
    return false;
  }
  const ok = saveTimelines(next);
  if (ok) {
    const parsed = Number(rawValue);
    if (Number.isFinite(parsed)) playheadSeconds.value = parsed;
  }
  return ok;
}

function handleCommitActionDuration(rawValue: string): boolean {
  if (!activeTimeline.value || !activeAction.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineActionDuration(latest, activeTimeline.value.id, activeAction.value.id, rawValue);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.actionDuration";
    return false;
  }
  return saveTimelines(next);
}

function handleCommitActionEasing(easing: string): boolean {
  if (!activeTimeline.value || !activeAction.value || activeAction.value.kind !== "camera-transition") return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineCameraActionEasing(latest, activeTimeline.value.id, activeAction.value.id, easing);
  return next ? saveTimelines(next) : false;
}

function handleCommitKeyframeTime(rawValue: string): boolean {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeTime(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id, rawValue);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.time";
    return false;
  }
  const ok = saveTimelines(next);
  if (ok) {
    const parsed = Number(rawValue);
    if (Number.isFinite(parsed)) playheadSeconds.value = parsed;
  }
  return ok;
}

function handleCommitKeyframeEasing(easing: string): boolean {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeEasing(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id, easing);
  if (next) return saveTimelines(next);
  return false;
}

function handleCommitKeyframeAxis(axisIndex: 0 | 1 | 2, rawValue: string): boolean {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeVectorAxis(
    latest,
    activeTimeline.value.id,
    activeTrack.value.id,
    activeKeyframe.value.id,
    axisIndex,
    rawValue
  );
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.value";
    return false;
  }
  seededTrackId.value = null;
  return saveTimelines(next);
}

function onColorInput(event: Event): void {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeColor(
    latest,
    activeTimeline.value.id,
    activeTrack.value.id,
    activeKeyframe.value.id,
    (event.target as HTMLInputElement).value
  );
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.color";
    return;
  }
  seededTrackId.value = null;
  saveTimelines(next);
}

function onOpacitySliderInput(event: Event): void {
  handleCommitKeyframeOpacity((event.target as HTMLInputElement).value);
}

function handleCommitKeyframeOpacity(rawValue: string): boolean {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return false;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = updateTimelineKeyframeOpacity(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id, rawValue);
  if (!next) {
    invalidKey.value = "reactWorkbench.timeline.invalid.opacity";
    return false;
  }
  seededTrackId.value = null;
  return saveTimelines(next);
}

function handleDeleteKeyframe(): void {
  if (!activeTimeline.value || !activeTrack.value || !activeKeyframe.value) return;
  const latest = getSceneTimelines(rawEditor.getSnapshot());
  const next = removeTimelineKeyframe(latest, activeTimeline.value.id, activeTrack.value.id, activeKeyframe.value.id);
  if (saveTimelines(next)) {
    selectedKeyframe.value = null;
    seededTrackId.value = null;
  }
}

function propertyLabel(property: TimelineKeyframeProperty): string {
  return t(`reactWorkbench.timeline.property.${property}`);
}

function nodeDisplayName(nodeId: string): string {
  const node = props.snapshot.nodes[nodeId];
  return node ? (node.name || node.id) : t("reactWorkbench.timeline.track.missingNode", { nodeId });
}

function formatMotionKindLabel(nodeId: string, motion: TriggerableNodeMotion): string {
  const baseKindLabel = t(`inspector.option.motion.kind.${motion.kind}.label` as TimelineMessageKey);
  if (motion.kind === "glb-clip" && motion.clipName) {
    return `${baseKindLabel} (${motion.clipName})`;
  }
  if (motion.kind === "uv-motion") {
    const details: string[] = [];
    if (motion.materialSlotKey) {
      const slot = resolveNodeUvMaterialSlot(props.snapshot, nodeId, motion.materialSlotKey);
      details.push(slot?.label ?? motion.materialSlotKey);
    }
    if (motion.action === "stop") {
      details.push(t("inspector.option.motion.uvAction.stop.label"));
    } else if (motion.action === "toggle") {
      details.push(t("inspector.option.motion.uvAction.toggle.label"));
    }
    return details.length > 0 ? `${baseKindLabel} (${details.join(" · ")})` : baseKindLabel;
  }
  return baseKindLabel;
}

function describeAction(action: TimelineAction): { targetLabel: string; kindLabel: string; missing: boolean } {
  if (action.kind === "camera-transition") {
    const view = resolveTimelineCameraActionView(props.snapshot, action);
    return {
      targetLabel: view ? (view.name || view.id) : t("reactWorkbench.timeline.action.missingCamera", { cameraViewId: action.cameraViewId }),
      kindLabel: t("reactWorkbench.timeline.action.cameraKind"),
      missing: !view
    };
  }
  const resolved = resolveTimelineNodeMotionAction(props.snapshot, action);
  if (!resolved) {
    return {
      targetLabel: nodeDisplayName(action.nodeId),
      kindLabel: t("reactWorkbench.timeline.action.missingMotion", { motionRef: formatTimelineActionMotionRef(action) }),
      missing: true
    };
  }
  return {
    targetLabel: nodeDisplayName(action.nodeId),
    kindLabel: formatMotionKindLabel(action.nodeId, resolved.motion),
    missing: false
  };
}

function getDisplayedActionTiming(action: TimelineAction): { start: number; span: number | null } {
  const drag = dragPreview.value;
  const start = drag?.kind === "action-move" && drag.actionId === action.id
    ? drag.startTimeSeconds
    : action.startTimeSeconds;
  const span = drag?.kind === "action-resize" && drag.actionId === action.id
    ? drag.durationSeconds
    : (action.durationSeconds ?? resolveTimelineActionNaturalDurationSeconds(action, props.snapshot));
  return { start, span };
}

function formatActionSpan(action: TimelineAction): string {
  const { start, span } = getDisplayedActionTiming(action);
  if (span !== null) {
    return `${formatShortSeconds(start)}–${formatShortSeconds(start + span)}`;
  }
  return `${formatShortSeconds(start)} · ${t("reactWorkbench.timeline.action.continuous")}`;
}

function actionBarInfo(action: TimelineAction): { style: CSSProperties; continuous: boolean } {
  const duration = Math.max(effectiveDuration.value, 1e-6);
  const { start, span } = getDisplayedActionTiming(action);
  const leftPercent = Math.min(Math.max((start / duration) * 100, 0), 100);
  const endTime = span !== null ? Math.min(start + span, duration) : duration;
  const widthPercent = Math.max(((endTime - start) / duration) * 100, 4);
  return {
    style: {
      left: `${leftPercent}%`,
      width: `${Math.min(widthPercent, 100 - leftPercent)}%`
    },
    continuous: span === null
  };
}

function getDisplayedKeyframeTime(trackId: string, keyframeId: string, timeSeconds: number): number {
  const drag = dragPreview.value;
  if (drag?.kind === "keyframe-move" && drag.trackId === trackId && drag.keyframeId === keyframeId) {
    return drag.timeSeconds;
  }
  return timeSeconds;
}

function markerLeftPercent(trackId: string, keyframeId: string, timeSeconds: number): number {
  if (effectiveDuration.value <= 0) return 0;
  const displayed = getDisplayedKeyframeTime(trackId, keyframeId, timeSeconds);
  return Math.min(Math.max((displayed / effectiveDuration.value) * 100, 0), 100);
}

function getTrackSpanStyle(track: TimelinePropertyTrack): CSSProperties | null {
  if (track.keyframes.length < 2 || effectiveDuration.value <= 0) return null;
  const points = track.keyframes
    .map((kf) => ({
      time: getDisplayedKeyframeTime(track.id, kf.id, kf.timeSeconds),
      value: kf.value
    }))
    .sort((a, b) => a.time - b.time);
  const firstTime = points[0]!.time;
  const lastTime = points[points.length - 1]!.time;
  const left = Math.min(Math.max((firstTime / effectiveDuration.value) * 100, 0), 100);
  const right = Math.min(Math.max((lastTime / effectiveDuration.value) * 100, 0), 100);
  const width = Math.max(right - left, 0.5);
  const style: CSSProperties = { left: `${left}%`, width: `${width}%` };
  if (track.property === "color") {
    const range = Math.max(lastTime - firstTime, 1e-6);
    const stops = points.map((pt) => `${String(pt.value)} ${(((pt.time - firstTime) / range) * 100).toFixed(1)}%`);
    style.background = `linear-gradient(90deg, ${stops.join(", ")})`;
  }
  return style;
}

function isMarkerSelected(trackId: string, keyframeId: string): boolean {
  return selectedKeyframe.value?.trackId === trackId && selectedKeyframe.value.keyframeId === keyframeId;
}
</script>
