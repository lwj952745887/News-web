/**
 * app.js - 主入口
 * 负责应用初始化、视图管理（主页/详情）、筛选、事件绑定
 */

const App = {
    /** 应用是否已初始化 */
    initialized: false,

    /** 原始数据引用 */
    _rawData: null,

    /** 资料文件及当前文件标签 */
    _fileItems: [],
    _marketFiles: [],
    _activeFileTag: 'all',
    _marketFilterYear: 'all',
    _marketFilterMonth: 'all',
    _hiddenFileIds: [],
    _uploadedFileUrls: new Map(),
    _pendingIndustryFiles: [],
    _pendingMarketFiles: [],
    _selectedReportTags: new Set(),
    _customReportTags: new Set(),

    /** 当前视图 */
    _currentView: 'home', // 'home' | 'detail'

    /** 当前详情分类 */
    _currentCategory: null,

    /** 当前详情页码 */
    _currentPage: 1,

    /**
     * 初始化应用
     */
    init: function () {
        if (this.initialized) return;
        this.initialized = true;
        this.bindEvents();
        this.checkAuth();
    },

    /**
     * 绑定全局事件
     */
    bindEvents: function () {
        // ---- 密码验证 ----
        const authBtn = document.getElementById('auth-btn');
        const passwordInput = document.getElementById('password-input');
        if (authBtn) {
            authBtn.addEventListener('click', () => this.handleAuth());
        }
        if (passwordInput) {
            passwordInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.handleAuth();
            });
        }

        // ---- 调试：清除锁定 ----
        const debugReset = document.getElementById('debug-reset');
        if (debugReset) {
            debugReset.addEventListener('click', () => {
                Auth.clearLockout();
                const input = document.getElementById('password-input');
                if (input) {
                    input.disabled = false;
                    input.focus();
                }
                document.getElementById('auth-btn').disabled = false;
                document.getElementById('auth-error').textContent = '✅ 锁定已清除，默认密码: admin';
            });
        }

        // ---- 管理员面板折叠 ----
        const adminToggle = document.getElementById('admin-toggle');
        if (adminToggle) {
            adminToggle.addEventListener('click', () => {
                const actions = document.getElementById('admin-actions');
                if (actions) {
                    actions.classList.toggle('collapsed');
                }
            });
        }

        // ---- 导入按钮 + 文件选择 ----
        const importBtn = document.getElementById('import-btn');
        const fileInput = document.getElementById('file-input');
        if (importBtn && fileInput) {
            importBtn.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    this._handleImport(file);
                }
                fileInput.value = '';
            });
        }

        [
            { buttonId: 'upload-industry-btn', inputId: 'industry-input' }
        ].forEach(({ buttonId, inputId }) => {
            const button = document.getElementById(buttonId);
            const input = document.getElementById(inputId);
            if (!button || !input) return;
            button.addEventListener('click', () => input.click());
            input.addEventListener('change', (e) => {
                const files = Array.from(e.target.files || []);
                if (files.length) this._showReportTagDialog(files);
                input.value = '';
            });
        });

        const marketUploadButton = document.getElementById('upload-market-btn');
        const marketInput = document.getElementById('market-input');
        if (marketUploadButton && marketInput) {
            marketUploadButton.addEventListener('click', () => marketInput.click());
            marketInput.addEventListener('change', (e) => {
                const files = Array.from(e.target.files || []);
                if (files.length) this._showMarketUploadDialog(files);
                marketInput.value = '';
            });
        }

        const marketUploadConfirm = document.getElementById('market-upload-confirm');
        if (marketUploadConfirm) {
            marketUploadConfirm.addEventListener('click', async () => {
                const files = this._pendingMarketFiles;
                const success = await this._handleDocumentUpload(files, 'market');
                if (success) {
                    document.getElementById('market-upload-status').textContent =
                        document.getElementById('market-dialog-status').textContent;
                    this._closeMarketUploadDialog();
                }
            });
        }

        ['market-upload-close', 'market-upload-cancel'].forEach(id => {
            const button = document.getElementById(id);
            if (button) button.addEventListener('click', () => this._closeMarketUploadDialog());
        });

        const reportTagOptions = document.getElementById('report-tag-options');
        if (reportTagOptions) {
            reportTagOptions.addEventListener('click', (e) => {
                const button = e.target.closest('[data-report-tag]');
                if (!button) return;
                const tag = button.dataset.reportTag;
                if (this._selectedReportTags.has(tag)) this._selectedReportTags.delete(tag);
                else this._selectedReportTags.add(tag);
                this._renderReportTagOptions();
            });
        }

        const customTagForm = document.getElementById('custom-report-tag-form');
        if (customTagForm) {
            customTagForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this._addCustomReportTags();
            });
        }

        const uploadConfirm = document.getElementById('report-upload-confirm');
        if (uploadConfirm) {
            uploadConfirm.addEventListener('click', async () => {
                if (!this._selectedReportTags.size) {
                    document.getElementById('report-tag-status').textContent = '请至少选择或新增一个标签。';
                    return;
                }
                uploadConfirm.disabled = true;
                const success = await this._handleDocumentUpload(
                    this._pendingIndustryFiles,
                    'industry',
                    Array.from(this._selectedReportTags)
                );
                uploadConfirm.disabled = false;
                if (success) this._closeReportTagDialog();
                else {
                    document.getElementById('report-tag-status').textContent =
                        document.getElementById('industry-upload-status').textContent;
                }
            });
        }

        ['report-tag-close', 'report-tag-cancel'].forEach(id => {
            const button = document.getElementById(id);
            if (button) button.addEventListener('click', () => this._closeReportTagDialog());
        });

        // ---- 清除数据按钮 ----
        const clearBtn = document.getElementById('clear-btn');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                if (confirm('确定要清空所有导入的数据吗？此操作不可恢复。')) {
                    DataStore.clearCache();
                    alert('数据已清空，页面将刷新。');
                    location.reload();
                }
            });
        }

        // ---- 诊断按钮 ----
        const debugBtn = document.getElementById('debug-btn');
        if (debugBtn) {
            debugBtn.addEventListener('click', () => this._showDebugPanel());
        }

        // ---- 导出按钮 ----
        const exportBtn = document.getElementById('export-btn');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => this._handleExport());
        }

        // ---- 诊断面板关闭 ----
        const debugClose = document.getElementById('debug-close');
        if (debugClose) {
            debugClose.addEventListener('click', () => {
                document.getElementById('debug-overlay').style.display = 'none';
            });
        }

        // ===== 筛选事件 =====

        // 公司下拉筛选
        const companySelect = document.getElementById('filter-company');
        if (companySelect) {
            companySelect.addEventListener('change', (e) => {
                Filter.state.company = e.target.value;
                this._onFilterChange();
            });
        }

        // 主题下拉筛选
        const topicSelect = document.getElementById('filter-topic');
        if (topicSelect) {
            topicSelect.addEventListener('change', (e) => {
                Filter.state.category = 'all';
                Filter.state.topic = e.target.value;
                this._onFilterChange();
            });
        }

        // 年份下拉筛选
        const yearSelect = document.getElementById('filter-year');
        if (yearSelect) {
            yearSelect.addEventListener('change', (e) => {
                Filter.state.year = e.target.value;
                this._onFilterChange();
            });
        }

        // 月份下拉筛选
        const monthSelect = document.getElementById('filter-month');
        if (monthSelect) {
            monthSelect.addEventListener('change', (e) => {
                Filter.state.month = e.target.value;
                this._onFilterChange();
            });
        }

        // 区域下拉筛选
        const regionSelect = document.getElementById('filter-region');
        if (regionSelect) {
            regionSelect.addEventListener('change', (e) => {
                Filter.state.region = e.target.value;
                this._onFilterChange();
            });
        }

        const fileTags = document.getElementById('file-tags');
        if (fileTags) {
            fileTags.addEventListener('click', (e) => {
                const button = e.target.closest('[data-file-tag]');
                if (!button) return;
                this._activeFileTag = button.dataset.fileTag || 'all';
                this._renderFiles();
            });
        }

        const fileList = document.getElementById('file-list');
        const marketList = document.getElementById('market-list');
        [fileList, marketList].filter(Boolean).forEach(container => {
            container.addEventListener('click', (e) => {
                const removeButton = e.target.closest('[data-remove-file]');
                if (removeButton) this._removeUploadedFile(removeButton.dataset.removeFile);
            });
        });

        const marketYear = document.getElementById('market-filter-year');
        const marketMonth = document.getElementById('market-filter-month');
        if (marketYear) {
            marketYear.addEventListener('change', (e) => {
                this._marketFilterYear = e.target.value;
                this._renderMarketFiles();
            });
        }
        if (marketMonth) {
            marketMonth.addEventListener('change', (e) => {
                this._marketFilterMonth = e.target.value;
                this._renderMarketFiles();
            });
        }

        const newsTags = document.getElementById('news-tags');
        if (newsTags) {
            newsTags.addEventListener('click', (e) => {
                const button = e.target.closest('[data-news-filter]');
                if (!button) return;

                const topicSelect = document.getElementById('filter-topic');
                const type = button.dataset.newsFilter;
                const value = button.dataset.value || 'all';
                Filter.state.category = type === 'category' ? value : 'all';
                Filter.state.topic = type === 'topic' ? value : 'all';
                if (topicSelect) topicSelect.value = Filter.state.topic;
                this._onFilterChange();
            });
        }

        // ===== 内容区事件委托（more / 返回 / 翻页） =====
        const contentEl = document.getElementById('news-content');
        if (contentEl) {
            contentEl.addEventListener('click', (e) => {
                // 点击 "more" 跳转到栏目详情
                const moreLink = e.target.closest('.cat-more');
                if (moreLink) {
                    const category = moreLink.dataset.category;
                    if (category) {
                        this._showCategoryDetail(category);
                    }
                    return;
                }

                // 点击 "返回首页"
                const backBtn = e.target.closest('#back-to-home');
                if (backBtn) {
                    this._showHome();
                    return;
                }

                // 点击翻页按钮
                const pageBtn = e.target.closest('.page-btn');
                if (pageBtn) {
                    const page = parseInt(pageBtn.dataset.page, 10);
                    if (page > 0 && this._currentCategory) {
                        this._currentPage = page;
                        this._showCategoryDetail(this._currentCategory, page);
                    }
                    return;
                }
            });
        }
    },

    /**
     * 筛选条件变化时统一处理
     */
    _onFilterChange: function () {
        this._currentPage = 1;
        if (this._rawData) Render.renderNewsTags(this._rawData, Filter.state);
        if (this._currentView === 'home') {
            this._renderHomeView();
        } else if (this._currentView === 'detail' && this._currentCategory) {
            this._renderDetailView(this._currentCategory, this._currentPage);
        }
    },

    /**
     * 显示首页
     */
    _showHome: function () {
        this._currentView = 'home';
        this._currentCategory = null;
        this._currentPage = 1;
        this._renderHomeView();
    },

    /**
     * 显示栏目详情
     */
    _showCategoryDetail: function (category, page) {
        this._currentView = 'detail';
        this._currentCategory = category;
        this._currentPage = page || 1;
        this._renderDetailView(category, this._currentPage);
    },

    /**
     * 渲染首页
     */
    _renderHomeView: function () {
        const emptyEl = document.getElementById('empty-state');
        const filterBar = document.getElementById('filter-bar');

        // 始终显示筛选栏
        if (filterBar) filterBar.style.display = 'flex';

        // 隐藏全屏空状态（用卡片内的"暂无相关新闻"替代）
        if (emptyEl) emptyEl.style.display = 'none';

        try {
            const data = this._rawData || { issues: [] };
            const filtered = Filter.apply(data.issues, Filter.state);
            this._updateNewsCount(filtered);
            Render.renderHome(filtered);
        } catch (e) {
            console.error('[App] 渲染首页失败:', e);
        }

    },

    /**
     * 渲染栏目详情
     */
    _renderDetailView: function (category, page) {
        const emptyEl = document.getElementById('empty-state');
        if (!this._rawData || !this._rawData.issues || this._rawData.issues.length === 0) {
            emptyEl.style.display = 'block';
            return;
        }

        try {
            const filtered = Filter.apply(this._rawData.issues, Filter.state);
            this._updateNewsCount(filtered);
            Render.renderCategoryDetail(category, filtered, page);
            emptyEl.style.display = 'none';
        } catch (e) {
            console.error('[App] 渲染详情页失败:', e);
        }
    },

    _updateNewsCount: function (issues) {
        const countEl = document.getElementById('news-count');
        if (!countEl) return;
        const count = (issues || []).reduce((total, issue) =>
            total + (issue.news || []).length, 0);
        countEl.textContent = count + ' 条新闻';
    },

    _renderFiles: function () {
        if (this._activeFileTag !== 'all'
            && !this._fileItems.some(file => (file.tags || []).includes(this._activeFileTag))) {
            this._activeFileTag = 'all';
        }
        Render.renderFileTags(this._fileItems, this._activeFileTag, 'file-tags');
        Render.renderFiles(this._fileItems, this._activeFileTag, 'file-list', 'file-count');
        this._renderMarketFiles();
    },

    _renderMarketFiles: function () {
        if (this._marketFilterYear !== 'all'
            && !this._marketFiles.some(file => String(file.year) === this._marketFilterYear)) {
            this._marketFilterYear = 'all';
        }
        Render.renderMarketFilters(this._marketFiles, this._marketFilterYear, this._marketFilterMonth);
        const filtered = this._marketFiles.filter(file =>
            (this._marketFilterYear === 'all' || String(file.year) === this._marketFilterYear)
            && (this._marketFilterMonth === 'all'
                || String(file.month).padStart(2, '0') === this._marketFilterMonth)
        );
        Render.renderFiles(filtered, 'all', 'market-list', 'market-count', '暂无本地市场资料');
    },

    _openFileDatabase: function () {
        if (!('indexedDB' in window)) {
            return Promise.reject(new Error('此浏览器不支持本地文件保存'));
        }

        return new Promise((resolve, reject) => {
            const request = indexedDB.open('news-web-files', 1);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains('uploads')) {
                    db.createObjectStore('uploads', { keyPath: 'id' });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('无法打开本地文件库'));
        });
    },

    _readUploadedFiles: async function () {
        const db = await this._openFileDatabase();
        try {
            return await new Promise((resolve, reject) => {
                const transaction = db.transaction('uploads', 'readonly');
                const request = transaction.objectStore('uploads').getAll();
                request.onsuccess = () => resolve(request.result || []);
                request.onerror = () => reject(request.error || new Error('无法读取本地资料'));
                transaction.onabort = () => reject(transaction.error || new Error('读取本地资料失败'));
            });
        } finally {
            db.close();
        }
    },

    _saveUploadedFiles: async function (records) {
        const db = await this._openFileDatabase();
        try {
            await new Promise((resolve, reject) => {
                const transaction = db.transaction('uploads', 'readwrite');
                const store = transaction.objectStore('uploads');
                records.forEach(record => store.put(record));
                transaction.oncomplete = resolve;
                transaction.onerror = () => reject(transaction.error || new Error('无法保存文件'));
                transaction.onabort = () => reject(transaction.error || new Error('文件保存失败'));
            });
        } finally {
            db.close();
        }
    },

    _deleteUploadedFileFromDatabase: async function (id) {
        const db = await this._openFileDatabase();
        try {
            await new Promise((resolve, reject) => {
                const transaction = db.transaction('uploads', 'readwrite');
                transaction.objectStore('uploads').delete(id);
                transaction.oncomplete = resolve;
                transaction.onerror = () => reject(transaction.error || new Error('无法删除文件'));
                transaction.onabort = () => reject(transaction.error || new Error('文件删除失败'));
            });
        } finally {
            db.close();
        }
    },

    _renderReportTagOptions: function () {
        const tags = Array.from(new Set([
            ...this._fileItems.flatMap(file => file.tags || []),
            ...this._customReportTags
        ])).sort();
        Render.renderReportTagOptions(tags, this._selectedReportTags);
    },

    _showReportTagDialog: function (files) {
        const allowedExtensions = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv']);
        const maxSize = 20 * 1024 * 1024;
        const invalid = files.find(file => {
            const extension = file.name.split('.').pop().toLowerCase();
            return !allowedExtensions.has(extension) || file.size > maxSize;
        });
        if (invalid) {
            const extension = invalid.name.split('.').pop().toLowerCase();
            document.getElementById('industry-upload-status').textContent = !allowedExtensions.has(extension)
                ? '暂不支持 .' + extension + ' 文件，请选择 PDF、Office、TXT、MD 或 CSV 文件。'
                : '文件“' + invalid.name + '”超过 20 MB，未上传。';
            return;
        }

        this._pendingIndustryFiles = files;
        this._selectedReportTags = new Set();
        this._customReportTags = new Set();
        const list = document.getElementById('report-upload-file-list');
        list.replaceChildren(...files.map(file => {
            const item = document.createElement('li');
            item.textContent = file.name;
            return item;
        }));
        document.getElementById('report-tag-status').textContent = '';
        this._renderReportTagOptions();
        document.getElementById('report-tag-overlay').style.display = 'flex';
        document.getElementById('custom-report-tag').focus();
    },

    _showMarketUploadDialog: function (files) {
        const allowedExtensions = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv']);
        const maxSize = 20 * 1024 * 1024;
        const invalid = files.find(file => {
            const extension = file.name.split('.').pop().toLowerCase();
            return !allowedExtensions.has(extension) || file.size > maxSize;
        });
        if (invalid) {
            const extension = invalid.name.split('.').pop().toLowerCase();
            document.getElementById('market-upload-status').textContent = !allowedExtensions.has(extension)
                ? '暂不支持 .' + extension + ' 文件，请选择 PDF、Office、TXT、MD 或 CSV 文件。'
                : '文件“' + invalid.name + '”超过 20 MB，未上传。';
            return;
        }

        this._pendingMarketFiles = files;
        document.getElementById('market-upload-file-list').replaceChildren(...files.map(file => {
            const item = document.createElement('li');
            item.textContent = file.name;
            return item;
        }));
        document.getElementById('market-upload-year').value = '';
        document.getElementById('market-upload-month').value = '';
        document.getElementById('market-dialog-status').textContent = '';
        document.getElementById('market-upload-overlay').style.display = 'flex';
        document.getElementById('market-upload-year').focus();
    },

    _addCustomReportTags: function () {
        const input = document.getElementById('custom-report-tag');
        const status = document.getElementById('report-tag-status');
        const values = input.value.split(/[,，、;；]+/).map(tag => tag.trim()).filter(Boolean);
        if (!values.length) {
            status.textContent = '请输入要新增的标签。';
            input.focus();
            return;
        }

        const existing = new Set(this._fileItems.flatMap(file => file.tags || []));
        values.forEach(value => {
            const matching = Array.from(existing).find(tag => tag.toLowerCase() === value.toLowerCase());
            const tag = matching || value;
            existing.add(tag);
            this._selectedReportTags.add(tag);
            if (!matching) this._customReportTags.add(tag);
        });
        input.value = '';
        status.textContent = '新标签已添加并选中。';
        this._renderReportTagOptions();
        input.focus();
    },

    _closeReportTagDialog: function () {
        const confirmButton = document.getElementById('report-upload-confirm');
        if (confirmButton.disabled) return;
        document.getElementById('report-tag-overlay').style.display = 'none';
        document.getElementById('report-upload-file-list').replaceChildren();
        document.getElementById('custom-report-tag').value = '';
        document.getElementById('report-tag-status').textContent = '';
        this._pendingIndustryFiles = [];
        this._selectedReportTags = new Set();
        this._customReportTags = new Set();
    },

    _closeMarketUploadDialog: function () {
        if (document.getElementById('market-upload-confirm').disabled) return;
        document.getElementById('market-upload-overlay').style.display = 'none';
        document.getElementById('market-upload-file-list').replaceChildren();
        document.getElementById('market-upload-year').value = '';
        document.getElementById('market-upload-month').value = '';
        document.getElementById('market-dialog-status').textContent = '';
        this._pendingMarketFiles = [];
    },

    _handleDocumentUpload: async function (files, section, reportTags) {
        reportTags = reportTags || [];
        const isMarket = section === 'market';
        const status = document.getElementById(isMarket ? 'market-dialog-status' : 'industry-upload-status');
        const button = document.getElementById(isMarket ? 'market-upload-confirm' : 'upload-industry-btn');
        const allowedExtensions = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv']);
        const maxSize = 20 * 1024 * 1024;
        const yearInput = document.getElementById('market-upload-year');
        const monthInput = document.getElementById('market-upload-month');
        const year = yearInput ? yearInput.value.trim() : '';
        const month = monthInput ? monthInput.value : '';
        if (isMarket && (!year || !month)) {
            status.textContent = '请先填写本地市场资料的年份和月份。';
            return;
        }
        if (isMarket && (!Number.isInteger(Number(year)) || Number(year) < 2000 || Number(year) > 2100)) {
            status.textContent = '年份请填写 2000 至 2100 之间的整数。';
            return;
        }

        const invalid = files.find(file => {
            const extension = file.name.split('.').pop().toLowerCase();
            return !allowedExtensions.has(extension) || file.size > maxSize;
        });
        if (invalid) {
            const extension = invalid.name.split('.').pop().toLowerCase();
            status.textContent = !allowedExtensions.has(extension)
                ? '暂不支持 .' + extension + ' 文件，请选择 PDF、Office、TXT、MD 或 CSV 文件。'
                : '文件“' + invalid.name + '”超过 20 MB，未上传。';
            return;
        }

        button.disabled = true;
        status.textContent = '正在保存资料...';
        try {
            const records = files.map(file => {
                const extension = file.name.split('.').pop().toLowerCase();
                return {
                    id: Date.now() + '-' + Math.random().toString(36).slice(2),
                    name: file.name,
                    description: isMarket
                        ? year + ' 年 ' + Number(month) + ' 月 · ' + this._formatFileSize(file.size)
                        : this._formatFileSize(file.size),
                    type: extension.toUpperCase(),
                    tags: isMarket ? ['本地市场'] : (reportTags.length ? reportTags : ['未分类']),
                    section: section,
                    year: isMarket ? year : '',
                    month: isMarket ? String(month).padStart(2, '0') : '',
                    blob: file
                };
            });
            await this._saveUploadedFiles(records);
            records.forEach(record => {
                record.url = URL.createObjectURL(record.blob);
                record.isUploaded = true;
                this._uploadedFileUrls.set(record.id, record.url);
            });
            if (isMarket) {
                this._marketFiles.push(...records);
            } else {
                this._fileItems.push(...records);
            }
            this._renderFiles();
            status.textContent = '已添加 ' + records.length + ' 个文件，仅当前浏览器可见。';
            return true;
        } catch (err) {
            status.textContent = '上传失败：' + err.message;
            return false;
        } finally {
            button.disabled = false;
        }
    },

    _removeUploadedFile: async function (id) {
        const file = [...this._fileItems, ...this._marketFiles].find(item => item.id === id);
        const status = document.getElementById(
            file && file.section === 'market' ? 'market-upload-status' : 'industry-upload-status'
        );
        try {
            if (file && file.isUploaded) {
                await this._deleteUploadedFileFromDatabase(id);
            } else {
                if (!this._hiddenFileIds.includes(id)) this._hiddenFileIds.push(id);
                localStorage.setItem('news_app_hidden_files', JSON.stringify(this._hiddenFileIds));
            }
            const url = this._uploadedFileUrls.get(id);
            if (url) URL.revokeObjectURL(url);
            this._uploadedFileUrls.delete(id);
            this._fileItems = this._fileItems.filter(file => file.id !== id);
            this._marketFiles = this._marketFiles.filter(file => file.id !== id);
            this._renderFiles();
            if (status) {
                status.textContent = file && file.isUploaded
                    ? '已从此浏览器移除该资料。'
                    : '已从当前浏览器资料列表隐藏；共享源文件未删除。';
            }
        } catch (err) {
            if (status) status.textContent = '删除失败：' + err.message;
        }
    },

    _formatFileSize: function (bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    },

    /**
     * 加载静态资料清单；失败时只影响左侧资料区，不阻断新闻加载。
     */
    _loadFileItems: async function () {
        const list = document.getElementById('file-list');
        const industryFiles = [];
        const marketFiles = [];
        let loadError = '';
        try {
            const hidden = localStorage.getItem('news_app_hidden_files');
            const hiddenIds = hidden ? JSON.parse(hidden) : [];
            if (!Array.isArray(hiddenIds) || !hiddenIds.every(id => typeof id === 'string')) {
                throw new Error('本地隐藏文件清单格式不正确');
            }
            this._hiddenFileIds = hiddenIds;
        } catch (err) {
            loadError = '本地隐藏文件清单读取失败：' + err.message;
            this._hiddenFileIds = [];
        }

        try {
            const response = await fetch('data/files.json');
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            if (!data || !Array.isArray(data.files)) {
                throw new Error('资料清单格式不正确');
            }
            data.files.forEach(file => {
                file.id = file.id || file.url;
                if (!this._hiddenFileIds.includes(file.id)) industryFiles.push(file);
            });
        } catch (err) {
            loadError += (loadError ? '；' : '') + '共享资料清单加载失败：' + err.message;
        }

        try {
            const uploaded = await this._readUploadedFiles();
            uploaded.forEach(file => {
                file.url = URL.createObjectURL(file.blob);
                file.isUploaded = true;
                this._uploadedFileUrls.set(file.id, file.url);
                if (file.section === 'market') {
                    marketFiles.push(file);
                } else {
                    file.section = 'industry';
                    industryFiles.push(file);
                }
            });
        } catch (err) {
            loadError += (loadError ? '；' : '') + '本地上传资料无法读取：' + err.message;
        }

        this._fileItems = industryFiles;
        this._marketFiles = marketFiles;
        this._renderFiles();
        const status = document.getElementById('industry-upload-status');
        if (status && loadError) status.textContent = loadError;
        if (list && !industryFiles.length && loadError) {
            list.textContent = loadError;
        }
    },

    /**
     * HTML 转义（防止 XSS）
     */
    _escapeHtml: function (str) {
        if (typeof str !== 'string') return String(str);
        return str
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    /* =========================================================
     *  密码验证 & 登录控制
     * ========================================================= */

    /**
     * 检查登录状态
     */
    checkAuth: function () {
        const lockStatus = Auth.isLocked();
        if (lockStatus.locked) {
            this.showLockMessage(lockStatus.remainingMinutes);
            return;
        }
        if (Auth.isLoggedIn()) {
            this.showApp();
        } else {
            this.showAuth();
        }
    },

    /**
     * 显示主界面
     */
    showApp: function () {
        document.getElementById('auth-overlay').style.display = 'none';
        document.getElementById('app').style.display = 'flex';
        this.loadAndDisplay();
    },

    /**
     * 显示密码验证页
     */
    showAuth: function () {
        document.getElementById('auth-overlay').style.display = 'flex';
        document.getElementById('app').style.display = 'none';
        document.getElementById('password-input').value = '';
        document.getElementById('password-input').focus();
    },

    /**
     * 处理密码验证
     */
    handleAuth: async function () {
        const input = document.getElementById('password-input');
        const errorEl = document.getElementById('auth-error');
        const password = input.value.trim();

        if (!password) {
            errorEl.textContent = '请输入密码';
            return;
        }

        const lockStatus = Auth.isLocked();
        if (lockStatus.locked) {
            this.showLockMessage(lockStatus.remainingMinutes);
            return;
        }

        const valid = await Auth.verify(password);
        if (valid) {
            Auth.createSession();
            errorEl.textContent = '';
            this.showApp();
        } else {
            const result = Auth.recordFailedAttempt();
            if (result.locked) {
                this.showLockMessage(result.remainingMinutes);
            } else {
                errorEl.textContent = '密码错误，还剩 ' + result.attemptsLeft + ' 次机会';
                input.value = '';
                input.focus();
            }
        }
    },

    /**
     * 显示锁定提示
     */
    showLockMessage: function (minutes) {
        const overlay = document.getElementById('auth-overlay');
        overlay.style.display = 'flex';
        document.getElementById('app').style.display = 'none';
        const errorEl = document.getElementById('auth-error');
        const input = document.getElementById('password-input');
        input.value = '';
        input.disabled = true;
        document.getElementById('auth-btn').disabled = true;
        errorEl.textContent = '密码错误次数过多，请 ' + minutes + ' 分钟后再试';

        setTimeout(() => {
            input.disabled = false;
            document.getElementById('auth-btn').disabled = false;
            errorEl.textContent = '';
            input.focus();
        }, minutes * 60 * 1000);
    },

    /* =========================================================
     *  数据加载 & 导入
     * ========================================================= */

    /**
     * 加载并展示数据
     */
    loadAndDisplay: async function () {
        const loadingEl = document.getElementById('loading-state');
        const contentEl = document.getElementById('news-content');
        const emptyEl = document.getElementById('empty-state');

        try {
            loadingEl.style.display = 'block';
            contentEl.innerHTML = '';
            emptyEl.style.display = 'none';

            const data = await DataStore.load();
            this._rawData = data;
            await this._loadFileItems();

            loadingEl.style.display = 'none';

            // 更新筛选下拉选项
            Render.updateFilterOptions(data);
            Render.renderNewsTags(data, Filter.state);

            // 初始状态：主页
            Filter.reset();
            this._currentView = 'home';
            this._renderHomeView();

        } catch (err) {
            loadingEl.style.display = 'none';
            contentEl.innerHTML = '<p style="text-align:center;color:#e74c3c;padding:2rem;">❌ 数据加载失败：' + err.message + '</p>';
        }
    },

    /**
     * 处理 Excel 文件导入
     */
    _handleImport: async function (file) {
        const ext = file.name.split('.').pop().toLowerCase();
        if (!['xlsx', 'xls'].includes(ext)) {
            this._showToast('请选择 .xlsx 或 .xls 格式的 Excel 文件', 'error');
            return;
        }

        const importBtn = document.getElementById('import-btn');
        importBtn.disabled = true;
        importBtn.textContent = '⏳ 导入中...';

        try {
            const result = await Import.process(file);

            if (result.success) {
                if (!result.data || !result.data.issues || !Array.isArray(result.data.issues) || result.data.issues.length === 0) {
                    console.error('[App] 导入数据格式异常:', result.data);
                    this._showToast('导入数据格式异常，请检查 Excel 文件', 'error');
                    return;
                }

                console.log('[App] 导入成功:', {
                    期数: result.data.issues.length,
                    总条数: result.data.issues.reduce((s, i) => s + (i.news || []).length, 0)
                });

                this._rawData = result.data;

                // 更新筛选下拉
                Render.updateFilterOptions(result.data);

                // 重置筛选条件，回到首页
                Filter.reset();
                this._resetFilterUI();
                Render.renderNewsTags(result.data, Filter.state);
                this._currentView = 'home';
                this._renderHomeView();

                this._showToast(result.message, 'success');
            } else {
                let msg = result.message;
                if (result.errors && result.errors.length > 0) {
                    msg += '（' + result.errors.slice(0, 5).join('；') + '）';
                    if (result.errors.length > 5) {
                        msg += '...共 ' + result.errors.length + ' 个错误';
                    }
                }
                this._showToast(msg, 'error');
            }
        } catch (err) {
            this._showToast('导入失败：' + err.message, 'error');
        } finally {
            importBtn.disabled = false;
            importBtn.textContent = '📥 导入';
        }
    },

    /**
     * 重置筛选 UI 到初始状态
     */
    _resetFilterUI: function () {
        const companySelect = document.getElementById('filter-company');
        if (companySelect) companySelect.value = 'all';

        const topicSelect = document.getElementById('filter-topic');
        if (topicSelect) topicSelect.value = 'all';

        const yearSelect = document.getElementById('filter-year');
        if (yearSelect) yearSelect.value = 'all';

        const monthSelect = document.getElementById('filter-month');
        if (monthSelect) monthSelect.value = 'all';

        const regionSelect = document.getElementById('filter-region');
        if (regionSelect) regionSelect.value = 'all';
    },

    /**
     * 显示诊断面板
     */
    _showDebugPanel: function () {
        const overlay = document.getElementById('debug-overlay');
        const body = document.getElementById('debug-body');
        if (!overlay || !body) return;

        const data = this._rawData;
        let html = '';

        // ---- localStorage 状态 ----
        html += '<h3>💾 缓存状态</h3>';
        html += '<div class="debug-section">';
        try {
            const raw = localStorage.getItem(DataStore.STORAGE_KEY);
            if (raw) {
                const cache = JSON.parse(raw);
                const totalItems = cache.data && cache.data.issues
                    ? cache.data.issues.reduce((s, i) => s + (i.news || []).length, 0) : 0;
                const totalIssues = cache.data && cache.data.issues ? cache.data.issues.length : 0;
                html += '<span class="label">LocalStorage：</span>✅ 有缓存 | ' + totalIssues + ' 期, ' + totalItems + ' 条<br>';
                html += '<span class="label">缓存时间：</span>' + new Date(cache.timestamp).toLocaleString() + '';
            } else {
                html += '<span class="label">LocalStorage：</span>❌ 无缓存数据';
            }
        } catch (e) {
            html += '<span class="label">LocalStorage：</span>⚠️ 读取失败: ' + this._escapeHtml(e.message);
        }
        html += '</div>';

        // ---- 内存数据 ----
        html += '<h3>📊 基本信息</h3>';
        html += '<div class="debug-section">';
        if (!data || !data.issues || data.issues.length === 0) {
            html += '<span class="label">内存数据：</span>❌ 当前页面没有数据</div>';
            body.innerHTML = html;
            overlay.style.display = 'flex';
            return;
        }
        const totalItems = data.issues.reduce((s, i) => s + (i.news || []).length, 0);
        html += '<span class="label">总期数：</span><span class="val">' + data.issues.length + '</span> &nbsp; ';
        html += '<span class="label">总新闻数：</span><span class="val">' + totalItems + '</span>';
        html += '</div>';

        // ---- 公司列表 ----
        const companies = new Set();
        data.issues.forEach(i => (i.news || []).forEach(n => { if (n.company) companies.add(n.company); }));
        html += '<h3>🏢 公司列表（下拉选项值）</h3>';
        html += '<div class="debug-section"><ul>';
        Array.from(companies).sort().forEach(c => {
            html += '<li>' + this._escapeHtml(c) + '</li>';
        });
        html += '</ul></div>';

        // ---- 当前筛选状态 ----
        html += '<h3>🔎 当前筛选条件</h3>';
        html += '<div class="debug-section"><span class="code">' + JSON.stringify(Filter.state, null, 2) + '</span></div>';

        // ---- 匹配测试 ----
        if (Filter.state.company !== 'all') {
            html += '<h3>🔬 公司匹配测试</h3>';
            html += '<div class="debug-section">';
            html += '<span class="label">选中值（下拉）：</span> <span class="code">' + this._escapeHtml(JSON.stringify(Filter.state.company)) + '</span><br>';
            html += '<span class="label">数据中的公司值对比：</span><ul>';
            Array.from(companies).sort().forEach(c => {
                const match = c.trim() === Filter.state.company.trim();
                html += '<li class="' + (match ? 'match' : 'mismatch') + '">'
                    + this._escapeHtml(JSON.stringify(c)) + (match ? ' ✅' : ' ❌') + '</li>';
            });
            html += '</ul></div>';
        }

        // ---- 原始数据预览 ----
        let sampleCount = 0;
        html += '<h3>📄 原始数据预览（前10条，公司字段）</h3>';
        html += '<div class="debug-section"><span class="code">';
        for (const issue of data.issues) {
            for (const item of (issue.news || [])) {
                if (sampleCount >= 10) break;
                html += '公司: ' + this._escapeHtml(JSON.stringify(item.company || '')) + ' / 类别: ' + this._escapeHtml(item.category || '') + '\n';
                sampleCount++;
            }
            if (sampleCount >= 10) break;
        }
        html += '</span></div>';

        // ---- 筛选结果预览 ----
        html += '<h3>🔍 筛选结果（按当前条件过滤后）</h3>';
        try {
            const filtered = Filter.apply(data.issues, Filter.state);
            const flat = Render._flattenNews(filtered);
            html += '<div class="debug-section">';
            html += '<span class="label">匹配条数：</span><span class="val">' + flat.length + '</span><br>';
            if (flat.length > 0) {
                html += '<span class="label">类别分布：</span>';
                const catCount = {};
                flat.forEach(item => {
                    const cat = item.category || '未分类';
                    catCount[cat] = (catCount[cat] || 0) + 1;
                });
                html += '<span class="code">' + JSON.stringify(catCount, null, 2) + '</span><br>';
                html += '<span class="label">前5条：</span><br><span class="code">';
                flat.slice(0, 5).forEach((item, i) => {
                    html += (i+1) + '. ' + this._escapeHtml(JSON.stringify({company: item.company, category: item.category, title: (item.title||'').substring(0,20)})) + '\n';
                });
                html += '</span>';
            } else {
                html += '<span style="color:red;">筛选后无数据！请检查下面是否存在类别与筛选不匹配的问题</span>';
            }
            html += '</div>';
        } catch (e) {
            html += '<div class="debug-section"><span style="color:red;">筛选执行出错: ' + this._escapeHtml(e.message) + '</span></div>';
        }

        body.innerHTML = html;
        overlay.style.display = 'flex';
    },

    /**
     * 显示 Toast 提示
     */
    _showToast: function (message, type) {
        const existing = document.getElementById('import-toast');
        if (existing) existing.remove();

        const toast = document.createElement('div');
        toast.id = 'import-toast';
        toast.className = 'toast ' + (type === 'success' ? 'toast-success' : 'toast-error');

        const icon = type === 'success' ? '✅' : '❌';
        toast.innerHTML = '<span class="toast-icon">' + icon + '</span><span class="toast-text">' + message + '</span>';

        document.body.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('toast-fadeout');
            setTimeout(() => toast.remove(), 400);
        }, 3000);
    },

    /**
     * 导出当前数据为标准 news.json 文件
     * 用户下载后可提交到 GitHub，使数据对所有用户可见
     */
    _handleExport: function () {
        if (!this._rawData || !this._rawData.issues || this._rawData.issues.length === 0) {
            this._showToast('暂无数据可导出，请先导入 Excel 文件', 'error');
            return;
        }

        try {
            // 构建导出的数据结构（纯净格式，不含内部 _ 前缀字段）
            const exportData = {
                issues: this._rawData.issues.map(issue => ({
                    issueNumber: issue.issueNumber,
                    publishDate: issue.publishDate,
                    news: (issue.news || []).map(item => ({
                        category: item.category,
                        title: item.title,
                        url: item.url,
                        company: item.company || '',
                        tags: item.tags || [],
                        region: item.region || ''
                    }))
                }))
            };

            // 转为 JSON 字符串（带缩进）
            const jsonStr = JSON.stringify(exportData, null, 2);

            // 创建 Blob 并触发下载
            const blob = new Blob([jsonStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'news.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            const totalItems = this._rawData.issues.reduce((s, i) => s + (i.news || []).length, 0);
            const totalIssues = this._rawData.issues.length;
            this._showToast('已导出 ' + totalIssues + ' 期共 ' + totalItems + ' 条新闻，请提交到 GitHub', 'success');
        } catch (e) {
            console.error('[App] 导出失败:', e);
            this._showToast('导出失败：' + e.message, 'error');
        }
    },

    /**
     * 手动刷新数据
     */
    refreshData: async function () {
        await this.loadAndDisplay();
    }
};

// DOM 加载完成后启动
document.addEventListener('DOMContentLoaded', () => App.init());
