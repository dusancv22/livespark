/**
 * LiveSpark Chat Admin JavaScript
 */

(function($) {
    'use strict';
    
    $(document).ready(function() {
        // Initialize color picker
        if (typeof $.fn.wpColorPicker !== 'undefined') {
            $('.color-picker').wpColorPicker();
        }
        
        // Connection test functionality
        $('#test-connection').on('click', function(e) {
            e.preventDefault();
            testSupabaseConnection();
        });
        
        // Auto-generate Website ID if empty
        if ($('input[name="livespark_chat_options[website_id]"]').val() === '') {
            $('input[name="livespark_chat_options[website_id]"]').val(generateWebsiteId());
        }
        
        // Form validation
        $('form').on('submit', function(e) {
            if (!validateForm()) {
                e.preventDefault();
            }
        });
        
        // Show/hide advanced options
        setupAdvancedToggle();
        
        // Real-time preview
        setupPreview();
        
        // Copy to clipboard functionality
        setupClipboard();
    });
    
    /**
     * Test Supabase connection
     */
    function testSupabaseConnection() {
        const $button = $('#test-connection');
        const $result = $('#test-result');
        const supabaseUrl = $('input[name="livespark_chat_options[supabase_url]"]').val();
        const supabaseKey = $('input[name="livespark_chat_options[supabase_anon_key]"]').val();
        
        if (!supabaseUrl || !supabaseKey) {
            $result.removeClass('success loading').addClass('error')
                   .text(livespark_admin.strings.test_error);
            return;
        }
        
        // Update UI
        $button.prop('disabled', true);
        $result.removeClass('success error').addClass('loading')
               .html('<span class="livespark-spinner"></span>' + livespark_admin.strings.testing);
        
        // Make AJAX request
        $.ajax({
            url: livespark_admin.ajax_url,
            type: 'POST',
            data: {
                action: 'livespark_test_connection',
                nonce: livespark_admin.nonce,
                supabase_url: supabaseUrl,
                supabase_anon_key: supabaseKey
            },
            timeout: 15000,
            success: function(response) {
                if (response.success) {
                    $result.removeClass('loading error').addClass('success')
                           .text(livespark_admin.strings.test_success);
                    showNotification('Connection successful!', 'success');
                } else {
                    $result.removeClass('loading success').addClass('error')
                           .text(response.data || livespark_admin.strings.test_error);
                    showNotification('Connection failed: ' + (response.data || 'Unknown error'), 'error');
                }
            },
            error: function(xhr, status, error) {
                let errorMessage = livespark_admin.strings.test_error;
                
                if (status === 'timeout') {
                    errorMessage = 'Connection timeout. Please check your Supabase URL.';
                } else if (xhr.responseJSON && xhr.responseJSON.data) {
                    errorMessage = xhr.responseJSON.data;
                }
                
                $result.removeClass('loading success').addClass('error')
                       .text(errorMessage);
                showNotification('Connection failed: ' + errorMessage, 'error');
            },
            complete: function() {
                $button.prop('disabled', false);
            }
        });
    }
    
    /**
     * Generate unique website ID
     */
    function generateWebsiteId() {
        const prefix = 'wp_';
        const timestamp = Date.now().toString(36);
        const random = Math.random().toString(36).substring(2, 8);
        return prefix + timestamp + '_' + random;
    }
    
    /**
     * Validate form before submission
     */
    function validateForm() {
        let isValid = true;
        const errors = [];
        
        // Check if widget is enabled but required fields are empty
        const isEnabled = $('input[name="livespark_chat_options[enabled]"]').is(':checked');
        
        if (isEnabled) {
            const supabaseUrl = $('input[name="livespark_chat_options[supabase_url]"]').val();
            const supabaseKey = $('input[name="livespark_chat_options[supabase_anon_key]"]').val();
            const websiteId = $('input[name="livespark_chat_options[website_id]"]').val();
            
            if (!supabaseUrl) {
                errors.push('Supabase URL is required when widget is enabled');
                highlightField('input[name="livespark_chat_options[supabase_url]"]');
                isValid = false;
            }
            
            if (!supabaseKey) {
                errors.push('Supabase Anon Key is required when widget is enabled');
                highlightField('input[name="livespark_chat_options[supabase_anon_key]"]');
                isValid = false;
            }
            
            if (!websiteId) {
                errors.push('Website ID is required when widget is enabled');
                highlightField('input[name="livespark_chat_options[website_id]"]');
                isValid = false;
            }
            
            // Validate URL format
            if (supabaseUrl && !isValidUrl(supabaseUrl)) {
                errors.push('Please enter a valid Supabase URL');
                highlightField('input[name="livespark_chat_options[supabase_url]"]');
                isValid = false;
            }
            
            // Validate color format
            const color = $('input[name="livespark_chat_options[primary_color]"]').val();
            if (color && !isValidHexColor(color)) {
                errors.push('Please enter a valid hex color');
                highlightField('input[name="livespark_chat_options[primary_color]"]');
                isValid = false;
            }
        }
        
        if (!isValid) {
            showNotification(errors.join('<br>'), 'error');
        }
        
        return isValid;
    }
    
    /**
     * Highlight invalid field
     */
    function highlightField(selector) {
        const $field = $(selector);
        $field.addClass('error');
        setTimeout(() => {
            $field.removeClass('error');
        }, 3000);
    }
    
    /**
     * Validate URL format
     */
    function isValidUrl(url) {
        try {
            new URL(url);
            return true;
        } catch {
            return false;
        }
    }
    
    /**
     * Validate hex color format
     */
    function isValidHexColor(color) {
        return /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/.test(color);
    }
    
    /**
     * Show notification
     */
    function showNotification(message, type) {
        const $notification = $('<div class="livespark-notice ' + type + '">' + message + '</div>');
        
        // Remove existing notifications
        $('.livespark-notice').remove();
        
        // Add new notification
        $('h1').after($notification);
        
        // Auto-hide after 5 seconds
        setTimeout(() => {
            $notification.fadeOut(() => {
                $notification.remove();
            });
        }, 5000);
        
        // Scroll to top to show notification
        $('html, body').animate({
            scrollTop: 0
        }, 500);
    }
    
    /**
     * Setup advanced options toggle
     */
    function setupAdvancedToggle() {
        const $advancedSection = $('#livespark_advanced_section');
        const $toggleButton = $('<button type="button" class="button button-secondary livespark-toggle-advanced">Show Advanced Options</button>');
        
        $advancedSection.before($toggleButton);
        $advancedSection.hide();
        
        $toggleButton.on('click', function() {
            if ($advancedSection.is(':visible')) {
                $advancedSection.slideUp();
                $(this).text('Show Advanced Options');
            } else {
                $advancedSection.slideDown();
                $(this).text('Hide Advanced Options');
            }
        });
    }
    
    /**
     * Setup real-time preview
     */
    function setupPreview() {
        const $preview = $('<div class="livespark-preview"><h3>Widget Preview</h3><div class="preview-container"></div></div>');
        $('.livespark-admin-sidebar').append($preview);
        
        // Update preview when settings change
        $('input, select').on('change input', debounce(updatePreview, 500));
        
        // Initial preview
        updatePreview();
    }
    
    /**
     * Update widget preview
     */
    function updatePreview() {
        const position = $('select[name="livespark_chat_options[position]"]').val();
        const color = $('input[name="livespark_chat_options[primary_color]"]').val();
        const enabled = $('input[name="livespark_chat_options[enabled]"]').is(':checked');
        
        const $container = $('.preview-container');
        
        if (!enabled) {
            $container.html('<p style="color: #666; font-style: italic;">Widget is disabled</p>');
            return;
        }
        
        const previewHtml = `
            <div class="widget-preview-frame" style="
                position: relative;
                width: 100%;
                height: 200px;
                background: #f5f5f5;
                border: 1px solid #ddd;
                border-radius: 8px;
                overflow: hidden;
            ">
                <div class="preview-widget" style="
                    position: absolute;
                    ${position === 'bottom-left' ? 'left' : 'right'}: 20px;
                    bottom: 20px;
                    width: 60px;
                    height: 60px;
                    background: ${color};
                    border-radius: 50%;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    font-size: 24px;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.2);
                    transition: all 0.3s ease;
                " title="Chat Widget">
                    💬
                </div>
                <div style="
                    position: absolute;
                    top: 10px;
                    left: 50%;
                    transform: translateX(-50%);
                    font-size: 12px;
                    color: #666;
                    background: white;
                    padding: 5px 10px;
                    border-radius: 15px;
                    border: 1px solid #ddd;
                ">
                    Preview
                </div>
            </div>
        `;
        
        $container.html(previewHtml);
        
        // Add hover effect
        $('.preview-widget').on('mouseenter', function() {
            $(this).css('transform', 'scale(1.1)');
        }).on('mouseleave', function() {
            $(this).css('transform', 'scale(1)');
        });
    }
    
    /**
     * Setup copy to clipboard
     */
    function setupClipboard() {
        // Add copy buttons for important values
        const $websiteIdField = $('input[name="livespark_chat_options[website_id]"]');
        const $copyButton = $('<button type="button" class="button button-small livespark-copy" data-clipboard-target="input[name=\'livespark_chat_options[website_id]\']">Copy</button>');
        
        $websiteIdField.after($copyButton);
        
        $('.livespark-copy').on('click', function(e) {
            e.preventDefault();
            
            const target = $($(this).data('clipboard-target'));
            if (target.length) {
                target.select();
                document.execCommand('copy');
                
                const $btn = $(this);
                const originalText = $btn.text();
                
                $btn.text('Copied!').addClass('success');
                setTimeout(() => {
                    $btn.text(originalText).removeClass('success');
                }, 2000);
            }
        });
    }
    
    /**
     * Debounce function
     */
    function debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }
    
    /**
     * Add custom CSS for error states
     */
    $('<style>')
        .prop('type', 'text/css')
        .html(`
            .form-table input.error,
            .form-table select.error,
            .form-table textarea.error {
                border-color: #dc3545 !important;
                box-shadow: 0 0 0 3px rgba(220, 53, 69, 0.1) !important;
            }
            
            .livespark-copy.success {
                background: #28a745 !important;
                color: white !important;
                border-color: #28a745 !important;
            }
            
            .livespark-spinner {
                display: inline-block;
                width: 16px;
                height: 16px;
                border: 2px solid #f3f3f3;
                border-top: 2px solid #667eea;
                border-radius: 50%;
                animation: spin 1s linear infinite;
                margin-right: 8px;
                vertical-align: middle;
            }
            
            @keyframes spin {
                0% { transform: rotate(0deg); }
                100% { transform: rotate(360deg); }
            }
            
            .livespark-toggle-advanced {
                margin-bottom: 15px;
            }
            
            .livespark-preview {
                background: white;
                border: 1px solid #e1e5e9;
                border-radius: 8px;
                padding: 20px;
                margin-bottom: 20px;
            }
            
            .livespark-preview h3 {
                margin: 0 0 15px 0;
                font-size: 16px;
                color: #333;
            }
        `)
        .appendTo('head');
    
})(jQuery);