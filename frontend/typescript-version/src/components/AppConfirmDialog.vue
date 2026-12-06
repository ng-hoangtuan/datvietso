<script setup lang="ts">
import { appDialogState, resolveAppDialog } from '@/composables/useAppDialog'

const onDialogModelUpdate = (val: boolean) => {
  if (!val) resolveAppDialog(false)
}
</script>

<template>
  <VDialog
    :model-value="appDialogState.open"
    max-width="460"
    @update:model-value="onDialogModelUpdate"
  >
    <VCard class="app-confirm-card rounded-xl overflow-hidden" elevation="8">
      <!-- Header với biểu tượng theo ngữ cảnh -->
      <div class="pa-5 pb-3 d-flex align-start gap-3">
        <VAvatar :color="appDialogState.color" variant="tonal" size="44" rounded="lg" class="flex-shrink-0">
          <VIcon :icon="appDialogState.icon" size="24" />
        </VAvatar>

        <div class="flex-grow-1" style="min-width: 0;">
          <div class="d-flex align-center justify-space-between gap-2">
            <h6 class="text-h6 font-weight-bold mb-1" style="line-height: 1.3;">
              {{ appDialogState.title }}
            </h6>
            <VBtn
              icon="ri-close-line"
              size="x-small"
              variant="text"
              color="secondary"
              @click="resolveAppDialog(false)"
            />
          </div>
          <p class="text-body-2 text-medium-emphasis mb-0" style="white-space: pre-line; line-height: 1.55;">
            {{ appDialogState.message }}
          </p>
        </div>
      </div>

      <!-- Khu vực nhập liệu cho chế độ prompt -->
      <div v-if="appDialogState.mode === 'prompt'" class="px-5 pb-2 pt-1">
        <div v-if="appDialogState.suggestions.length" class="d-flex flex-wrap gap-1 mb-3">
          <VChip
            v-for="s in appDialogState.suggestions"
            :key="s"
            size="x-small"
            variant="tonal"
            :color="appDialogState.inputValue === s ? appDialogState.color : 'secondary'"
            class="cursor-pointer"
            @click="appDialogState.inputValue = s; appDialogState.errorText = ''"
          >
            {{ s }}
          </VChip>
        </div>

        <VTextarea
          v-model="appDialogState.inputValue"
          :label="appDialogState.inputLabel"
          :placeholder="appDialogState.inputPlaceholder"
          :error-messages="appDialogState.errorText"
          rows="2"
          auto-grow
          variant="outlined"
          density="comfortable"
          autofocus
          @update:model-value="appDialogState.errorText = ''"
          @keydown.ctrl.enter="resolveAppDialog(true)"
        />
      </div>

      <VDivider class="mt-2" />

      <!-- Hành động -->
      <div class="pa-4 d-flex align-center justify-end gap-2 bg-surface">
        <VBtn
          v-if="appDialogState.mode !== 'alert'"
          variant="outlined"
          color="secondary"
          class="text-none px-4"
          @click="resolveAppDialog(false)"
        >
          {{ appDialogState.cancelText }}
        </VBtn>
        <VBtn
          :color="appDialogState.color"
          variant="flat"
          class="text-none px-5 font-weight-semibold"
          @click="resolveAppDialog(true)"
        >
          {{ appDialogState.confirmText }}
        </VBtn>
      </div>
    </VCard>
  </VDialog>
</template>
