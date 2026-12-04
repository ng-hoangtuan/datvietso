<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useTheme } from 'vuetify'
import { useAuthStore } from '@/stores/useAuthStore'

import logo from '@images/logo.svg?raw'
import authV1MaskDark from '@images/pages/auth-v1-mask-dark.png'
import authV1MaskLight from '@images/pages/auth-v1-mask-light.png'
import authV1Tree2 from '@images/pages/auth-v1-tree-2.png'
import authV1Tree from '@images/pages/auth-v1-tree.png'

const router = useRouter()
const authStore = useAuthStore()
const vuetifyTheme = useTheme()

const formRef = ref<any>(null)
const form = ref({
  employee_code: '',
  password: '',
  remember: true,
})

const isPasswordVisible = ref(false)
const localError = ref('')

// Đổi mật khẩu lần đầu
const isChangePasswordOpen = ref(false)
const newPassForm = ref({ password: '', confirm: '' })
const isSavingPass = ref(false)
const passError = ref('')

const authThemeMask = computed(() => {
  return vuetifyTheme.global.name.value === 'light'
    ? authV1MaskLight
    : authV1MaskDark
})

const handleLogin = async () => {
  localError.value = ''

  if (!form.value.employee_code.trim()) {
    localError.value = 'Vui lòng nhập email công ty hoặc mã nhân sự.'
    return
  }

  if (!form.value.password) {
    localError.value = 'Vui lòng nhập mật khẩu.'
    return
  }

  try {
    const loggedUser = await authStore.login(form.value.employee_code.trim(), form.value.password, form.value.remember)
    if (loggedUser?.mustChangePassword) {
      isChangePasswordOpen.value = true
    } else {
      router.push('/dashboard')
    }
  } catch (err: any) {
    localError.value = err.message || 'Đăng nhập không thành công.'
  }
}

const handleConfirmChangePassword = async () => {
  passError.value = ''
  if (!newPassForm.value.password || newPassForm.value.password.length < 6) {
    passError.value = 'Mật khẩu mới phải có ít nhất 6 ký tự.'
    return
  }
  if (newPassForm.value.password !== newPassForm.value.confirm) {
    passError.value = 'Mật khẩu xác nhận không khớp.'
    return
  }
  isSavingPass.value = true
  try {
    await authStore.changePassword(newPassForm.value.password)
    isChangePasswordOpen.value = false
    router.push('/dashboard')
  } catch (e: any) {
    passError.value = e.message || 'Lỗi khi đổi mật khẩu.'
  } finally {
    isSavingPass.value = false
  }
}

const handleSkipChangePassword = () => {
  isChangePasswordOpen.value = false
  router.push('/dashboard')
}
</script>

<template>
  <div class="auth-wrapper d-flex align-center justify-center pa-4">
    <VCard class="auth-card pa-6 pa-sm-8 rounded-xl elevation-6" max-width="430" width="100%">
      <!-- Thương hiệu Đất Việt -->
      <div class="d-flex flex-column align-center text-center mb-6">
        <RouterLink to="/" class="d-flex align-center gap-3 text-decoration-none mb-4">
          <div class="d-flex brand-logo-wrap" v-html="logo" />
          <span class="font-weight-bold text-h4 text-uppercase text-primary tracking-wide">
            Đất Việt
          </span>
        </RouterLink>

        <h4 class="text-h5 font-weight-bold text-high-emphasis mb-0">
          Đăng nhập
        </h4>
      </div>

      <!-- Thông báo lỗi -->
      <VAlert
        v-if="localError || authStore.errorMessage"
        type="error"
        variant="tonal"
        density="compact"
        class="mb-4 rounded-lg"
        closable
        @click:close="localError = ''; authStore.errorMessage = ''"
      >
        {{ localError || authStore.errorMessage }}
      </VAlert>

      <VForm ref="formRef" @submit.prevent="handleLogin">
        <VRow dense>
          <!-- Email công ty -->
          <VCol cols="12" class="mb-2">
            <VTextField
              v-model="form.employee_code"
              label="Email công ty"
              placeholder="name@datvietso.vn"
              prepend-inner-icon="ri-mail-line"
              variant="outlined"
              density="comfortable"
              autocomplete="username"
              autofocus
            />
          </VCol>

          <!-- Mật khẩu -->
          <VCol cols="12" class="mb-1">
            <VTextField
              v-model="form.password"
              label="Mật khẩu"
              placeholder="············"
              prepend-inner-icon="ri-lock-password-line"
              variant="outlined"
              density="comfortable"
              :type="isPasswordVisible ? 'text' : 'password'"
              autocomplete="current-password"
              :append-inner-icon="isPasswordVisible ? 'ri-eye-off-line' : 'ri-eye-line'"
              @click:append-inner="isPasswordVisible = !isPasswordVisible"
            />
          </VCol>

          <!-- Ghi nhớ đăng nhập -->
          <VCol cols="12" class="d-flex align-center justify-space-between mb-3">
            <VCheckbox
              v-model="form.remember"
              label="Ghi nhớ đăng nhập"
              density="compact"
              hide-details
            />
          </VCol>

          <!-- Nút Đăng nhập -->
          <VCol cols="12">
            <VBtn
              block
              type="submit"
              color="primary"
              size="large"
              class="rounded-lg font-weight-bold login-submit-btn"
              :loading="authStore.isLoading"
            >
              Đăng nhập
            </VBtn>
          </VCol>
        </VRow>
      </VForm>
    </VCard>

    <VImg
      class="auth-footer-start-tree d-none d-md-block"
      :src="authV1Tree"
      :width="250"
    />

    <VImg
      :src="authV1Tree2"
      class="auth-footer-end-tree d-none d-md-block"
      :width="350"
    />

    <!-- bg img -->
    <VImg
      class="auth-footer-mask d-none d-md-block"
      :src="authThemeMask"
    />

    <!-- Dialog Đổi mật khẩu lần đầu -->
    <VDialog
      v-model="isChangePasswordOpen"
      persistent
      max-width="440"
    >
      <VCard class="pa-4 rounded-xl">
        <VCardItem class="text-center pb-2">
          <VAvatar color="warning" variant="tonal" size="52" class="mx-auto mb-3">
            <VIcon icon="ri-shield-keyhole-line" size="28" />
          </VAvatar>
          <h3 class="text-h6 font-weight-bold">
            Đổi mật khẩu lần đầu
          </h3>
          <p class="text-body-2 text-medium-emphasis mb-0 mt-1">
            Vui lòng cập nhật mật khẩu mới để bảo vệ tài khoản của bạn.
          </p>
        </VCardItem>

        <VCardText class="pt-3">
          <VAlert
            v-if="passError"
            type="error"
            variant="tonal"
            density="compact"
            class="mb-3"
          >
            {{ passError }}
          </VAlert>

          <VTextField
            v-model="newPassForm.password"
            label="Mật khẩu mới *"
            placeholder="············"
            type="password"
            variant="outlined"
            density="comfortable"
            class="mb-3"
          />

          <VTextField
            v-model="newPassForm.confirm"
            label="Xác nhận mật khẩu mới *"
            placeholder="············"
            type="password"
            variant="outlined"
            density="comfortable"
          />
        </VCardText>

        <VCardActions class="justify-end gap-2 pt-0 px-4 pb-2">
          <VBtn
            variant="text"
            color="secondary"
            @click="handleSkipChangePassword"
          >
            Để sau
          </VBtn>
          <VBtn
            color="primary"
            variant="flat"
            :loading="isSavingPass"
            @click="handleConfirmChangePassword"
          >
            Cập nhật mật khẩu
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </div>
</template>

<style lang="scss">
@use "@core/scss/template/pages/page-auth";

.brand-logo-wrap svg {
  width: 38px;
  height: 38px;
}

.tracking-wide {
  letter-spacing: 0.04em;
}

.login-submit-btn {
  height: 46px !important;
  letter-spacing: 0.02em;
}

.gap-2 {
  gap: 8px;
}

.gap-3 {
  gap: 12px;
}
</style>
