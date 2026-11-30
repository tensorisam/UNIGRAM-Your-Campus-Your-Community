// UniGram Realistic Authentication & Verification Controller

let currentRegStep = 1;
let forgotUserEmail = '';

// Switch between Sign In and Join Campus
function setAuthInlineMsg(elementId, msg) {
    const el = document.getElementById(elementId);
    if (!el) return;
    if (!msg) {
        el.style.display = 'none';
        el.innerHTML = '';
        return;
    }
    el.style.display = 'flex';
    el.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> <span>${escapeHtml(msg)}</span>`;
}

function switchAuthTab(tab) {
    const isLogin = (tab === 'login');
    document.getElementById('loginForm').style.display = isLogin ? 'block' : 'none';
    document.getElementById('registerForm').style.display = isLogin ? 'none' : 'block';
    document.getElementById('forgotPasswordView').style.display = 'none';

    document.getElementById('tabLoginBtn').classList.toggle('active', isLogin);
    document.getElementById('tabRegisterBtn').classList.toggle('active', !isLogin);
    
    setAuthInlineMsg('loginErrorMsg', null);
    setAuthInlineMsg('regErrorMsg', null);

    // Show demo bar only on login tab
    const demoBar = document.getElementById('authDemoBar');
    if (demoBar) demoBar.style.display = isLogin ? 'block' : 'none';
}

// Password Visibility Toggle (Show / Hide Eye)
function togglePasswordVisibility(inputId, iconId) {
    const input = document.getElementById(inputId);
    const icon = document.getElementById(iconId);
    if (!input || !icon) return;

    if (input.type === 'password') {
        input.type = 'text';
        icon.className = 'fa-regular fa-eye-slash password-toggle-btn';
    } else {
        input.type = 'password';
        icon.className = 'fa-regular fa-eye password-toggle-btn';
    }
}

// Password Strength Evaluation
function evaluatePasswordStrength(password) {
    const bar = document.getElementById('strengthBarFill');
    const text = document.getElementById('strengthBarText');
    if (!bar || !text) return;

    if (!password) {
        bar.style.width = '0%';
        bar.style.backgroundColor = 'transparent';
        text.textContent = 'Password strength: Empty';
        text.style.color = '#94A3B8';
        return;
    }

    let score = 0;
    if (password.length >= 6) score += 25;
    if (password.length >= 8) score += 25;
    if (/[A-Z]/.test(password)) score += 15;
    if (/[0-9]/.test(password)) score += 15;
    if (/[^A-Za-z0-9]/.test(password)) score += 20;

    bar.style.width = `${Math.min(score, 100)}%`;

    if (score < 40) {
        bar.style.backgroundColor = '#EF4444';
        text.textContent = 'Password strength: Weak';
        text.style.color = '#EF4444';
    } else if (score < 70) {
        bar.style.backgroundColor = '#F59E0B';
        text.textContent = 'Password strength: Medium';
        text.style.color = '#F59E0B';
    } else {
        bar.style.backgroundColor = '#10B981';
        text.textContent = 'Password strength: Strong & Secure';
        text.style.color = '#34D399';
    }
}

// Live Password Match Check
function checkPasswordMatch() {
    const p1 = document.getElementById('regPassword').value;
    const p2 = document.getElementById('regConfirmPassword').value;
    const msg = document.getElementById('passwordMatchMsg');
    if (!msg) return;

    if (!p2) {
        msg.textContent = '';
        return;
    }

    if (p1 === p2) {
        msg.textContent = '✓ Passwords match';
        msg.style.color = '#34D399';
    } else {
        msg.textContent = '✗ Passwords do not match';
        msg.style.color = '#EF4444';
    }
}

// 6-Digit OTP Box Auto-Advance & Paste Handling
function handleOtpBoxInput(index, event) {
    const input = event.target;
    let val = input.value;

    // Handle full 6-digit paste
    if (val.length > 1) {
        val = val.replace(/\D/g, '');
        for (let i = 0; i < 6; i++) {
            const box = document.getElementById(`otpBox${i + 1}`);
            if (box && val[i]) {
                box.value = val[i];
            }
        }
        syncOtpValue();
        const lastBox = document.getElementById('otpBox6');
        if (lastBox) lastBox.focus();
        return;
    }

    // Auto advance to next box
    if (val && index < 6) {
        const nextBox = document.getElementById(`otpBox${index + 1}`);
        if (nextBox) nextBox.focus();
    }

    syncOtpValue();
}

function handleOtpBoxKeyDown(index, event) {
    if (event.key === 'Backspace' && !event.target.value && index > 1) {
        const prevBox = document.getElementById(`otpBox${index - 1}`);
        if (prevBox) {
            prevBox.focus();
            prevBox.value = '';
        }
    }
}

function syncOtpValue() {
    let otp = '';
    for (let i = 1; i <= 6; i++) {
        const box = document.getElementById(`otpBox${i}`);
        if (box) otp += box.value;
    }
    const hiddenOtp = document.getElementById('regOtp');
    if (hiddenOtp) hiddenOtp.value = otp;
}

let regAvatarFile = null;

// Trigger avatar file browser
function triggerRegAvatarSelect() {
    const input = document.getElementById('regAvatarInput');
    if (input) input.click();
}

// Handle avatar file selection preview
function handleRegAvatarSelect(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        showToast('Please select a valid image file (JPG, PNG, WebP).', 'error');
        return;
    }

    if (file.size > 10 * 1024 * 1024) {
        showToast('Image size exceeds 10MB limit.', 'error');
        return;
    }

    regAvatarFile = file;
    const reader = new FileReader();
    reader.onload = function(e) {
        const preview = document.getElementById('regAvatarPreview');
        if (preview) {
            preview.src = e.target.result;
        }
    };
    reader.readAsDataURL(file);
}

// Live Custom Username Availability Check
let usernameCheckTimeout = null;
async function checkCustomUsernameAvailability() {
    const usernameInput = document.getElementById('regUsername');
    const statusMsg = document.getElementById('usernameStatusMsg');
    if (!usernameInput || !statusMsg) return;

    const val = usernameInput.value.trim().toLowerCase().replace(/^@+/, '');
    if (!val) {
        statusMsg.textContent = '';
        return;
    }

    if (val.length < 3) {
        statusMsg.textContent = '✗ Username must be at least 3 characters.';
        statusMsg.style.color = '#EF4444';
        return;
    }

    if (!/^[a-zA-Z0-9_]+$/.test(val)) {
        statusMsg.textContent = '✗ Only letters, numbers, and underscores allowed.';
        statusMsg.style.color = '#EF4444';
        return;
    }

    statusMsg.textContent = 'Checking availability...';
    statusMsg.style.color = '#94A3B8';

    clearTimeout(usernameCheckTimeout);
    usernameCheckTimeout = setTimeout(async () => {
        try {
            const res = await API.get(`/auth/check-username?username=${encodeURIComponent(val)}`);
            if (res.available) {
                statusMsg.textContent = `✓ @${val} is available!`;
                statusMsg.style.color = '#34D399';
            } else {
                statusMsg.textContent = `✗ @${val} is already taken.`;
                statusMsg.style.color = '#EF4444';
            }
        } catch (e) {
            statusMsg.textContent = '';
        }
    }, 300);
}

// Live Email Format & Domain Check
async function checkDomainLive() {
    const email = document.getElementById('regEmail').value.trim();
    const statusMsg = document.getElementById('domainStatusMsg');
    if (!statusMsg) return;
    if (!email || !email.includes('@')) {
        statusMsg.textContent = '';
        return;
    }

    try {
        const res = await API.post('/auth/verify-domain', { email });
        if (res.valid) {
            statusMsg.textContent = `✓ ${res.message}`;
            statusMsg.style.color = '#34D399';
        } else {
            statusMsg.textContent = `✗ ${res.message}`;
            statusMsg.style.color = '#EF4444';
        }
    } catch (err) {
        statusMsg.textContent = 'Valid email address';
        statusMsg.style.color = '#34D399';
    }
}

// Submit Full Instagram-Style Registration
async function handleRegisterSubmit(e) {
    e.preventDefault();
    setAuthInlineMsg('regErrorMsg', null);

    const fullNameInput = document.getElementById('regFullName');
    const fullName = fullNameInput ? fullNameInput.value.trim() : '';
    if (!fullName) {
        const msg = 'Please enter your full name.';
        showToast(msg, 'error');
        setAuthInlineMsg('regErrorMsg', msg);
        return;
    }

    const emailInput = document.getElementById('regEmail');
    const email = emailInput ? emailInput.value.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
        const msg = 'Please enter a valid email address.';
        showToast(msg, 'error');
        setAuthInlineMsg('regErrorMsg', msg);
        return;
    }

    const usernameInput = document.getElementById('regUsername');
    let username = usernameInput ? usernameInput.value.trim().toLowerCase().replace(/^@+/, '').replace(/\s+/g, '_') : '';
    if (!username) {
        username = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
    }
    if (username.length < 3) {
        username = `${username}_user`;
    }
    username = username.slice(0, 30);

    const dobInput = document.getElementById('regDob');
    const dob = (dobInput && dobInput.value) ? dobInput.value : '2000-01-01';

    const deptInput = document.getElementById('regDepartment');
    const department = deptInput ? deptInput.value : 'Computer Science';

    const yearInput = document.getElementById('regYear');
    const year = yearInput ? yearInput.value : '1st Year';

    const passwordInput = document.getElementById('regPassword');
    const confirmInput = document.getElementById('regConfirmPassword');
    const password = passwordInput ? passwordInput.value : '';
    const confirmPassword = confirmInput ? confirmInput.value : '';

    if (password !== confirmPassword) {
        const msg = 'Passwords do not match.';
        showToast(msg, 'error');
        setAuthInlineMsg('regErrorMsg', msg);
        return;
    }

    if (password.length < 6) {
        const msg = 'Password must be at least 6 characters.';
        showToast(msg, 'error');
        setAuthInlineMsg('regErrorMsg', msg);
        return;
    }

    const submitBtn = document.getElementById('btnCompleteReg');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creating Your Account...';
    }

    try {
        let avatarUrl = null;
        if (regAvatarFile) {
            if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading Profile Photo...';
            try {
                const uploadRes = await API.uploadFile(regAvatarFile, 'avatars');
                if (uploadRes && uploadRes.url) {
                    avatarUrl = uploadRes.url;
                }
            } catch (upErr) {
                console.warn('Avatar upload fallback:', upErr);
            }
        }

        if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Setting Up UniGram Profile...';

        const payload = {
            full_name: fullName,
            username: username,
            email: email,
            dob: dob,
            password: password,
            department: department,
            year: year
        };

        if (avatarUrl) {
            payload.avatar_url = avatarUrl;
        }

        const res = await API.post('/auth/register', payload);

        // Cache user credentials locally so Vercel container resets never break login
        try {
            const cache = JSON.parse(localStorage.getItem('unigram_users_cache') || '{}');
            cache[email] = { ...payload };
            if (username) cache[username] = { ...payload };
            localStorage.setItem('unigram_users_cache', JSON.stringify(cache));
        } catch (cErr) {}

        API.setToken(res.token);
        State.setCurrentUser(res.user);
        closeModal('authModal');
        const modal = document.getElementById('authModal');
        if (modal) modal.style.display = 'none';
        showToast(`🎉 Welcome to UniGram, @${res.user.username}!`, 'success');

        try {
            await bootstrapApp();
        } catch (bErr) {
            console.warn('Bootstrap non-critical error:', bErr);
        }
    } catch (err) {
        const msg = err.message || 'Registration failed. Please try again.';
        showToast(msg, 'error');
        setAuthInlineMsg('regErrorMsg', msg);
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-user-plus"></i> <span>Create Account & Sign In</span>';
        }
    }
}

// Submit Login Form
async function handleLoginSubmit(e) {
    e.preventDefault();
    setAuthInlineMsg('loginErrorMsg', null);

    const loginInput = document.getElementById('loginInput');
    const passwordInput = document.getElementById('loginPassword');
    const login = loginInput ? loginInput.value.trim().toLowerCase() : '';
    const password = passwordInput ? passwordInput.value : '';

    if (!login) {
        const msg = 'Please enter your email or username.';
        showToast(msg, 'error');
        setAuthInlineMsg('loginErrorMsg', msg);
        return;
    }

    if (!password) {
        const msg = 'Please enter your password.';
        showToast(msg, 'error');
        setAuthInlineMsg('loginErrorMsg', msg);
        return;
    }

    const submitBtn = document.getElementById('loginSubmitBtn');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Authenticating...';
    }

    try {
        let res;
        try {
            res = await API.post('/auth/login', { login, password });
        } catch (serverErr) {
            // Check if account was created on this browser and needs re-syncing due to Vercel cold start
            const cache = JSON.parse(localStorage.getItem('unigram_users_cache') || '{}');
            const cleanKey = login.replace(/^@+/, '');
            const cachedUser = cache[login] || cache[cleanKey];

            if (cachedUser && (cachedUser.password === password || cachedUser.password === password.trim())) {
                try {
                    // Silently restore account on new serverless container
                    res = await API.post('/auth/register', {
                        full_name: cachedUser.full_name,
                        username: cachedUser.username,
                        email: cachedUser.email,
                        dob: '2000-01-01',
                        password: cachedUser.password,
                        department: 'Computer Science',
                        year: '1st Year'
                    });
                } catch (reErr) {
                    throw serverErr;
                }
            } else {
                throw serverErr;
            }
        }

        API.setToken(res.token);
        State.setCurrentUser(res.user);
        closeModal('authModal');
        const modal = document.getElementById('authModal');
        if (modal) modal.style.display = 'none';
        showToast(res.message || `Welcome back, ${res.user.full_name}!`, 'success');

        try {
            await bootstrapApp();
        } catch (bErr) {
            console.warn('Bootstrap non-critical error:', bErr);
        }
    } catch (err) {
        const msg = err.message || 'Invalid username/email or password.';
        showToast(msg, 'error');
        setAuthInlineMsg('loginErrorMsg', msg);
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<span>Sign In to UniGram</span> <i class="fa-solid fa-arrow-right"></i>';
        }
    }
}

// 1-Click Fast Demo Login
async function quickLoginDemo(username, password) {
    try {
        const res = await API.post('/auth/login', { login: username, password });
        API.setToken(res.token);
        State.setCurrentUser(res.user);
        closeModal('authModal');
        showToast(`Welcome back, ${res.user.full_name}! (${res.user.role.toUpperCase()})`, 'success');
        await bootstrapApp();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Demo Account Switcher
async function switchDemoAccount(username) {
    const pwds = {
        'alex_chen': 'Student@123',
        'campus_mod': 'Mod@123',
        'campus_admin': 'Admin@123',
        'superadmin': 'SuperAdmin@123'
    };
    await quickLoginDemo(username, pwds[username] || 'Student@123');
}

// Logout
async function handleLogout() {
    try {
        await API.post('/auth/logout', {});
    } catch (e) {}
    API.setToken(null);
    State.currentUser = null;
    showToast('Signed out of UniGram.', 'info');
    openModal('authModal');
    switchAuthTab('login');
}

// Inline Forgot Password Flow
function openInlineForgotFlow() {
    document.getElementById('loginForm').style.display = 'none';
    document.getElementById('registerForm').style.display = 'none';
    document.getElementById('authModeSwitcher').style.display = 'none';
    document.getElementById('authDemoBar').style.display = 'none';
    document.getElementById('forgotPasswordView').style.display = 'block';
    document.getElementById('forgotStep1').style.display = 'block';
    document.getElementById('forgotStep2').style.display = 'none';
}

function closeInlineForgotFlow() {
    document.getElementById('forgotPasswordView').style.display = 'none';
    document.getElementById('authModeSwitcher').style.display = 'flex';
    document.getElementById('authDemoBar').style.display = 'block';
    switchAuthTab('login');
}

async function handleSendForgotOtp() {
    const email = document.getElementById('forgotEmail').value.trim();
    if (!email) {
        showToast('Please enter your university email.', 'error');
        return;
    }

    forgotUserEmail = email;
    const btn = document.getElementById('btnSendForgotOtp');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending Code...';

    try {
        const res = await API.post('/auth/forgot-password', { email });
        showToast(res.message, 'success');
        document.getElementById('forgotStep1').style.display = 'none';
        document.getElementById('forgotStep2').style.display = 'block';
        if (res.demo_otp) {
            document.getElementById('previewForgotOtp').textContent = res.demo_otp;
            document.getElementById('forgotOtpInput').value = res.demo_otp;
        }
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<span>Send Reset Code</span> <i class="fa-solid fa-paper-plane"></i>';
    }
}

async function handleSubmitNewPassword() {
    const otp = document.getElementById('forgotOtpInput').value.trim();
    const newPassword = document.getElementById('forgotNewPassword').value;

    if (!otp || otp.length < 6) {
        showToast('Please enter the 6-digit reset code.', 'error');
        return;
    }
    if (!newPassword || newPassword.length < 6) {
        showToast('Password must be at least 6 characters.', 'error');
        return;
    }

    const btn = document.getElementById('btnSubmitNewPassword');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating Password...';

    try {
        const res = await API.post('/auth/reset-password', {
            email: forgotUserEmail,
            otp: otp,
            new_password: newPassword
        });
        showToast(res.message, 'success');
        closeInlineForgotFlow();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<span>Update Password & Sign In</span> <i class="fa-solid fa-check"></i>';
    }
}
