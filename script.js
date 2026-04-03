import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getFirestore, collection, addDoc, getDocs, doc, getDoc, query, where, updateDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

// ==========================================
// 🔴 PASTE YOUR FIREBASE CONFIGURATION HERE
// ==========================================
const firebaseConfig = {
    apiKey: "AIzaSyBWGxMeFwWOYMCEY4bHassUejl8puWdMx0",
    authDomain: "placement-cell-system.firebaseapp.com",
    projectId: "placement-cell-system",
    storageBucket: "placement-cell-system.firebasestorage.app",
    messagingSenderId: "411977268369",
    appId: "1:411977268369:web:a942d769ff71973d3e5330",
    measurementId: "G-W4QXLGWEEM"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- Application State ---
let currentUserRole = null;
let currentStudentData = null; // Holds our Firestore /users/ record if student
let currentUserId = null; // Auth UID
let companiesData = [];
let filteredCompanies = [];
let isFilterApplied = false;

// --- DOM Elements ---
const navbar = document.getElementById('navbar');
const navLinks = document.getElementById('nav-links');
const logoutBtn = document.getElementById('logout-btn');
const sections = document.querySelectorAll('main > section');

const loginForm = document.getElementById('login-form');
const addCompanyForm = document.getElementById('add-company-form');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    showSection('login-section');
    navbar.classList.add('hidden');
});

// --- Navigation Logic ---
function showSection(sectionId) {
    sections.forEach(sec => {
        sec.classList.remove('active');
        sec.classList.add('hidden');
    });

    const target = document.getElementById(sectionId);
    target.classList.remove('hidden');
    target.classList.add('active');

    document.querySelectorAll('.nav-links a').forEach(link => {
        if (link.dataset.target === sectionId) {
            link.classList.add('active');
        } else {
            link.classList.remove('active');
        }
    });

    if (sectionId === 'student-dashboard') populateStudentDashboard();
    if (sectionId === 'admin-dashboard') populateAdminDashboard();
    if (sectionId === 'company-list-section') populateCompanyList();
    if (sectionId === 'placement-status-section') populateStatus();
}

// Ensure function is available globally for html onclick attributes
window.showSection = showSection;

function updateNavigation() {
    navbar.classList.remove('hidden');
    navLinks.innerHTML = '';

    if (currentUserRole === 'student') {
        navLinks.innerHTML = `
            <li><a data-target="student-dashboard" class="active">Dashboard</a></li>
            <li><a data-target="company-list-section">Companies</a></li>
            <li><a data-target="placement-status-section">My Status</a></li>
        `;
    } else if (currentUserRole === 'admin') {
        navLinks.innerHTML = `
            <li><a data-target="admin-dashboard" class="active">Dashboard</a></li>
            <li><a data-target="company-list-section">All Companies</a></li>
        `;
    }

    document.querySelectorAll('.nav-links a').forEach(link => {
        link.addEventListener('click', (e) => {
            showSection(e.target.dataset.target);
        });
    });
}

// --- Login / Logout ---
loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    // We visually ignore the role dropdown to securely verify via Firestore.
    // The UI is kept the same intentionally based on user requirements.
    const email = document.getElementById('email').value; // Currently used for email
    const password = document.getElementById('password').value;
    const btn = loginForm.querySelector('button');
    const originalText = btn.innerHTML;

    btn.innerHTML = "Logging in...";
    btn.disabled = true;

    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;
        currentUserId = user.uid;

        // Fetch User record from Firestore (/users/{uid})
        const userDocRef = doc(db, "users", user.uid);
        const userDoc = await getDoc(userDocRef);

        if (userDoc.exists()) {
            const userData = userDoc.data();
            currentUserRole = userData.role; // 'student' or 'admin'

            if (currentUserRole === 'student') {
                currentStudentData = userData;
            }

            updateNavigation();

            // Initial data pull
            await fetchAllCompanies();

            if (currentUserRole === 'student') {
                showSection('student-dashboard');
            } else {
                showSection('admin-dashboard');
            }
        } else {
            alert("No user profile found in database!");
            await signOut(auth);
        }
    } catch (error) {
        alert("Login failed: " + error.message);
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
});

logoutBtn.addEventListener('click', async () => {
    try {
        await signOut(auth);
        currentUserRole = null;
        currentStudentData = null;
        currentUserId = null;
        navbar.classList.add('hidden');
        showSection('login-section');
        loginForm.reset();
    } catch (error) {
        console.error("Sign out error", error);
    }
});

// --- Fetch Helpers ---
async function fetchAllCompanies() {
    const q = query(collection(db, "companies"));
    const querySnapshot = await getDocs(q);
    companiesData = [];
    querySnapshot.forEach((docSnap) => {
        companiesData.push({ id: docSnap.id, ...docSnap.data() });
    });
}

async function getStudentApplications() {
    if (!currentUserId) return [];
    const q = query(collection(db, "applications"), where("studentId", "==", currentUserId));
    const querySnapshot = await getDocs(q);
    const applications = [];
    querySnapshot.forEach((docSnap) => {
        applications.push({ id: docSnap.id, ...docSnap.data() });
    });
    return applications;
}

// --- Student Operations ---
async function populateStudentDashboard() {
    if (!currentStudentData) return;

    document.getElementById('student-name').textContent = currentStudentData.name;
    document.getElementById('student-dept').textContent = `${currentStudentData.dept} | CGPA: ${currentStudentData.cgpa || "N/A"}`;

    const skillsContainer = document.getElementById('student-skills');
    const skills = currentStudentData.skills || [];
    skillsContainer.innerHTML = skills.map(skill => `<span class="tag">${skill}</span>`).join('');

    renderCompanies('student-companies-list', true, true);
}

// --- Admin Operations ---
async function populateAdminDashboard() {
    const tbody = document.getElementById('admin-students-list');
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;">Loading students...</td></tr>`;

    const appsTbody = document.getElementById('admin-applications-list');
    if (appsTbody) appsTbody.innerHTML = `<tr><td colspan="4" style="text-align:center;">Loading applications...</td></tr>`;

    // Fetch all students
    const q = query(collection(db, "users"), where("role", "==", "student"));
    const querySnapshot = await getDocs(q);
    let studentsHtml = '';
    const studentsMap = {};

    querySnapshot.forEach((docSnap) => {
        const student = docSnap.data();
        studentsMap[docSnap.id] = student.name;
        let badgeClass = 'status-pending';

        studentsHtml += `
            <tr>
                <td><strong>${docSnap.id.substring(0, 6)}...</strong></td>
                <td>${student.name}</td>
                <td>${student.dept}</td>
                <td>${student.cgpa || 'N/A'}</td>
                <td><span class="status-badge ${badgeClass}">Active</span></td>
            </tr>
        `;
    });

    if (studentsHtml === '') studentsHtml = `<tr><td colspan="5" style="text-align:center;">No students found</td></tr>`;
    tbody.innerHTML = studentsHtml;

    // Fetch companies map
    if (companiesData.length === 0) await fetchAllCompanies();
    const companiesMap = {};
    companiesData.forEach(c => companiesMap[c.id] = c.name);

    if (appsTbody) {
        // Fetch applications
        const appsSnap = await getDocs(collection(db, "applications"));
        let appsHtml = '';

        appsSnap.forEach(docSnap => {
            const app = docSnap.data();
            const appId = docSnap.id;
            const studentName = studentsMap[app.studentId] || "Unknown Student";
            const companyName = companiesMap[app.companyId] || "Unknown Company";

            let displayStatus = app.status;
            if (displayStatus === 'Applied') displayStatus = 'Applied';

            let badgeClass = 'status-not-selected';
            if (displayStatus === 'Selected') badgeClass = 'status-selected';
            if (displayStatus === 'Applied') badgeClass = 'status-pending';
            if (displayStatus === 'Rejected') badgeClass = 'status-not-selected';

            appsHtml += `
                <tr>
                    <td>${studentName}</td>
                    <td>${companyName}</td>
                    <td><span class="status-badge ${badgeClass}">${displayStatus}</span></td>
                    <td>
                        <select onchange="updateApplicationStatus('${appId}', this.value)" style="width:auto; padding: 0.25rem 0.5rem; border-radius: 6px; border: 1px solid var(--border-color); background: var(--surface-color);">
                            <option value="Applied" ${app.status === 'Applied' ? 'selected' : ''}>Applied</option>
                            <option value="Selected" ${app.status === 'Selected' ? 'selected' : ''}>Selected</option>
                            <option value="Rejected" ${displayStatus === 'Rejected' ? 'selected' : ''}>Rejected</option>
                        </select>
                    </td>
                </tr>
            `;
        });

        if (appsHtml === '') appsHtml = `<tr><td colspan="4" style="text-align:center;">No applications found</td></tr>`;
        appsTbody.innerHTML = appsHtml;
    }
}

window.updateApplicationStatus = async function (appId, newStatus) {
    try {
        await updateDoc(doc(db, "applications", appId), {
            status: newStatus
        });
        // visually re-fetch the dashboard
        populateAdminDashboard();
    } catch (err) {
        alert("Error updating status: " + err.message);
    }
}

addCompanyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('new-company-name').value;
    const role = document.getElementById('new-company-role').value;
    const eligibility = parseFloat(document.getElementById('new-company-eligibility').value);
    const packageVal = document.getElementById('new-company-package').value;

    const btn = addCompanyForm.querySelector('button');
    btn.innerHTML = "Adding...";
    btn.disabled = true;

    try {
        await addDoc(collection(db, "companies"), {
            name: name,
            role: role,
            package: packageVal,
            eligibility: eligibility,
            createdAt: new Date()
        });

        addCompanyForm.reset();
        alert("New company added successfully!");

        // Refresh local cache and UI
        await fetchAllCompanies();
        const activeSection = document.querySelector('section.active').id;
        if (activeSection === 'company-list-section') populateCompanyList();

    } catch (error) {
        alert("Error adding company: " + error.message);
    } finally {
        btn.innerHTML = "Add Company";
        btn.disabled = false;
    }
});

// --- Joint Operations (Company List) ---
async function populateCompanyList() {
    document.getElementById('all-companies-grid').innerHTML = '<p>Loading companies...</p>';

    await fetchAllCompanies();

    filteredCompanies = []; // 🔥 ADD THIS
    isFilterApplied = false; // Reset filter state on reload

    renderCompanies('all-companies-grid', currentUserRole === 'student', false);
}

async function renderCompanies(containerId, isStudent, recommendedOnly) {
    const container = document.getElementById(containerId);
    let listToRender = [...companiesData];

    let applicationsMap = {};
    if (isStudent) {
        const apps = await getStudentApplications();
        apps.forEach(app => { applicationsMap[app.companyId] = app });
    }

    if (recommendedOnly && isStudent) {
        let recommendations = listToRender.filter(c => !applicationsMap[c.id] && currentStudentData.cgpa >= c.eligibility);
        
        recommendations = recommendations.map(c => {
            let recommendedMatch = "👍 Good Match";
            const reqRole = (c.role || "").toLowerCase();
            const studentSkills = currentStudentData.skills || [];
            let hasSkillMatch = studentSkills.some(skill => reqRole.includes(skill.toLowerCase()));
            
            if (hasSkillMatch) recommendedMatch = "🔥 High Match";
            return { ...c, recommendedMatch };
        });

        // Sort so High Match is first
        recommendations.sort((a, b) => {
            if(a.recommendedMatch === "🔥 High Match" && b.recommendedMatch !== "🔥 High Match") return -1;
            if(a.recommendedMatch !== "🔥 High Match" && b.recommendedMatch === "🔥 High Match") return 1;
            return 0;
        });

        listToRender = recommendations.slice(0, 3);
    }

    if (listToRender.length === 0) {
        container.innerHTML = `<p style="grid-column: 1/-1; color: var(--text-secondary);">No companies found.</p>`;
        return;
    }

    container.innerHTML = listToRender.map(company => {
        let actionMarkup = '';
        if (isStudent) {
            const isEligible = currentStudentData.cgpa >= company.eligibility;
            const hasApplied = !!applicationsMap[company.id];

            if (hasApplied) {
                actionMarkup = `<button class="btn btn-disabled w-100" disabled>Already Applied</button>`;
            } else if (!isEligible) {
                actionMarkup = `
                    <div style="color: var(--danger-color); font-size: 0.85rem; margin-bottom: 0.5rem; text-align: center;">
                        Requires ${company.eligibility} CGPA
                    </div>
                    <button class="btn btn-disabled w-100" disabled>Not Eligible</button>
                `;
            } else {
                actionMarkup = `<button class="btn btn-primary w-100" onclick="applyToCompany('${company.id}')">Apply Now</button>`;
            }
        } else {
            actionMarkup = `
                <div style="background: rgba(0,0,0,0.02); padding: 0.75rem; border-radius: 8px; text-align: center;">
                    <span style="color: var(--text-secondary); font-size: 0.85rem;">Active Campaign</span>
                </div>
            `;
        }

        let recBadgeMarkup = '';
        if (recommendedOnly && company.recommendedMatch) {
            let badgeStyle = company.recommendedMatch === '🔥 High Match' 
               ? 'background: #ffecd1; color: #ff9f1c;' 
               : 'background: #e9ecef; color: var(--text-secondary);';
            recBadgeMarkup = `<span class="tag" style="${badgeStyle} margin: 0 0 0.5rem 0; display: inline-block;">${company.recommendedMatch}</span>`;
        }

        return `
            <div class="card">
                ${recBadgeMarkup}
                <div class="d-flex justify-between align-center" style="margin-bottom: 0.5rem;">
                    <h3 style="margin-bottom: 0;">${company.name}</h3>
                    <span class="tag package-tag">${company.package} LPA</span>
                </div>
                <p style="color: var(--primary-color); font-weight: 500; font-size: 0.95rem; margin-bottom: 1rem;">${company.role}</p>
                <div style="margin-bottom: 1.5rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
                    <span class="tag" style="background: #e9ecef; color: var(--text-secondary); margin: 0;">Eligibility: ${company.eligibility} CGPA</span>
                </div>
                ${actionMarkup}
            </div>
        `;
    }).join('');
}

window.applyFilters = function () {
    isFilterApplied = true;
    const searchText = document.getElementById("search-input").value.toLowerCase();
    const cgpaValue = parseFloat(document.getElementById("cgpa-filter").value);

    filteredCompanies = companiesData.filter(company => {
        let matchSearch = company.name.toLowerCase().includes(searchText);
        let matchCGPA = isNaN(cgpaValue) || company.eligibility <= cgpaValue;
        return matchSearch && matchCGPA;
    });

    renderFilteredCompanies();
};

async function renderFilteredCompanies() {
    const container = document.getElementById("all-companies-grid");

    let listToRender = (filteredCompanies.length === 0 && !isFilterApplied) ? companiesData : filteredCompanies;

    let applicationsMap = {};
    if (currentUserRole === "student") {
        const apps = await getStudentApplications();
        apps.forEach(app => {
            applicationsMap[app.companyId] = app;
        });
    }

    if (listToRender.length === 0) {
        container.innerHTML = `<p style="grid-column: 1/-1; color: var(--danger-color); font-weight: 500;">No companies found ❌</p>`;
        return;
    }

    container.innerHTML = listToRender.map(company => {

        let actionMarkup = '';

        if (currentUserRole === "student") {
            const isEligible = currentStudentData.cgpa >= company.eligibility;
            const hasApplied = !!applicationsMap[company.id];

            if (hasApplied) {
                actionMarkup = `<button class="btn btn-disabled w-100" disabled>Already Applied</button>`;
            } else if (!isEligible) {
                actionMarkup = `
                    <div style="color: var(--danger-color); font-size: 0.85rem; margin-bottom: 0.5rem; text-align: center;">
                        Requires ${company.eligibility} CGPA
                    </div>
                    <button class="btn btn-disabled w-100" disabled>Not Eligible</button>
                `;
            } else {
                actionMarkup = `<button class="btn btn-primary w-100" onclick="applyToCompany('${company.id}')">Apply Now</button>`;
            }
        } else {
            actionMarkup = `
                <div style="background: rgba(0,0,0,0.02); padding: 0.75rem; border-radius: 8px; text-align: center;">
                    <span style="color: var(--text-secondary); font-size: 0.85rem;">Active Campaign</span>
                </div>
            `;
        }

        return `
            <div class="card">
                <div class="d-flex justify-between align-center" style="margin-bottom: 0.5rem;">
                    <h3 style="margin-bottom: 0;">${company.name}</h3>
                    <span class="tag package-tag">${company.package} LPA</span>
                </div>
                <p style="color: var(--primary-color); font-weight: 500; font-size: 0.95rem; margin-bottom: 1rem;">${company.role}</p>
                <div style="margin-bottom: 1.5rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
                    <span class="tag" style="background: #e9ecef; color: var(--text-secondary); margin: 0;">Eligibility: ${company.eligibility} CGPA</span>
                </div>
                ${actionMarkup}
            </div>
        `;
    }).join('');
}

// Global apply function
window.applyToCompany = async function (companyId) {
    if (!currentUserId) return;

    try {
        // Prevent duplicate applications by checking Firebase
        const q = query(
            collection(db, "applications"),
            where("studentId", "==", currentUserId),
            where("companyId", "==", companyId)
        );
        const querySnapshot = await getDocs(q);

        if (!querySnapshot.empty) {
            alert("You have already applied to this company!");
            return;
        }

        await addDoc(collection(db, "applications"), {
            studentId: currentUserId,
            companyId: companyId,
            status: "Applied",
            appliedAt: new Date()
        });

        alert(`Successfully applied!`);

        // Re-render current segment
        const activeSection = document.querySelector('section.active').id;
        if (activeSection === 'student-dashboard') populateStudentDashboard();
        if (activeSection === 'company-list-section') populateCompanyList();

    } catch (error) {
        alert("Could not apply. Error: " + error.message);
    }
}

// --- Placement Status View ---
async function populateStatus() {
    const statusContainer = document.getElementById('my-status-card');
    statusContainer.innerHTML = '<p>Loading your applications...</p>';

    const apps = await getStudentApplications();

    if (apps.length === 0) {
        statusContainer.innerHTML = `
            <div style="text-align:center; padding: 2rem;">
                <h3 style="color: var(--text-secondary);">No Applications Found</h3>
                <p style="color: var(--text-secondary);">You haven't applied to any companies yet.</p>
                <button class="btn btn-primary" style="margin-top: 1rem;" onclick="showSection('company-list-section')">Browse Companies</button>
            </div>
        `;
        return;
    }

    if (companiesData.length === 0) await fetchAllCompanies();

    let tableRows = '';

    apps.forEach(app => {
        const c = companiesData.find(comp => comp.id === app.companyId);
        if (!c) return;

        let displayStatus = app.status;
        if (displayStatus === 'applied') {
            displayStatus = 'Applied';
        }

        let badgeClass = 'status-not-selected';
        if (displayStatus === 'Selected') badgeClass = 'status-selected';
        if (displayStatus === 'Applied') badgeClass = 'status-pending';
        if (displayStatus === 'Rejected') badgeClass = 'status-not-selected';

        tableRows += `
            <tr>
                <td><strong>${c.name}</strong></td>
                <td>${c.role}</td>
                <td>${c.package} LPA</td>
                <td>
                    <span class="status-badge ${badgeClass}">${displayStatus}</span>
                </td>
            </tr>
        `;
    });

    statusContainer.innerHTML = `
        <h3 style="margin-bottom: 1.5rem;">My Application Status</h3>
        <div class="table-responsive">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Company Name</th>
                        <th>Role</th>
                        <th>Package</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRows}
                </tbody>
            </table>
        </div>
    `;
}
