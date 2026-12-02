<?php
/**
 * Widget functionality for LiveSpark Chat
 *
 * @package LiveSparkChat
 */

// Prevent direct access
if (!defined('ABSPATH')) {
    exit;
}

/**
 * LiveSpark Widget Class
 */
class LiveSpark_Widget {
    
    /**
     * Constructor
     */
    public function __construct() {
        add_action('wp_footer', array($this, 'render_widget'));
        add_action('wp_enqueue_scripts', array($this, 'enqueue_widget_styles'));
        
        // Add body class for widget positioning
        add_filter('body_class', array($this, 'add_body_class'));
        
        // AJAX endpoints for frontend
        add_action('wp_ajax_livespark_init_session', array($this, 'init_session'));
        add_action('wp_ajax_nopriv_livespark_init_session', array($this, 'init_session'));
    }
    
    /**
     * Check if widget should be displayed on current page
     */
    private function should_display_widget() {
        // Don't show on admin pages
        if (is_admin()) {
            return false;
        }
        
        // Get plugin options
        $options = get_option('livespark_chat_options', array());
        
        // Check if widget is enabled
        if (!isset($options['enabled']) || !$options['enabled']) {
            return false;
        }
        
        // Check if required settings are configured
        if (empty($options['supabase_url']) || empty($options['supabase_anon_key'])) {
            return false;
        }
        
        // Check mobile display setting
        if (wp_is_mobile() && isset($options['show_on_mobile']) && !$options['show_on_mobile']) {
            return false;
        }
        
        // Check excluded pages
        if (isset($options['exclude_pages']) && is_array($options['exclude_pages'])) {
            $current_url = $_SERVER['REQUEST_URI'];
            foreach ($options['exclude_pages'] as $exclude_path) {
                if (strpos($current_url, trim($exclude_path)) !== false) {
                    return false;
                }
            }
        }
        
        // Check if this is a specific post/page that should be excluded
        if (is_singular()) {
            $post_id = get_the_ID();
            $exclude_post = get_post_meta($post_id, '_livespark_exclude', true);
            if ($exclude_post) {
                return false;
            }
        }
        
        return true;
    }
    
    /**
     * Render the chat widget
     */
    public function render_widget() {
        if (!$this->should_display_widget()) {
            return;
        }
        
        $options = get_option('livespark_chat_options', array());
        $config = $this->get_widget_config($options);
        
        // Output widget container
        echo '<div id="livespark-chat-widget" data-config="' . esc_attr(json_encode($config)) . '"></div>';
        
        // Load widget script
        $this->load_widget_script($options);
    }
    
    /**
     * Get widget configuration
     */
    private function get_widget_config($options) {
        $config = array(
            'supabaseUrl' => $options['supabase_url'],
            'supabaseAnonKey' => $options['supabase_anon_key'],
            'websiteId' => $options['website_id'],
            'position' => isset($options['position']) ? $options['position'] : 'bottom-right',
            'primaryColor' => isset($options['primary_color']) ? $options['primary_color'] : '#3B82F6',
            'apiEndpoint' => rest_url('livespark/v1/'),
            'nonce' => wp_create_nonce('livespark_nonce'),
            'pageUrl' => get_permalink(),
            'pageTitle' => get_the_title(),
            'language' => get_locale(),
        );
        
        // Add customer data if user is logged in and setting is enabled
        if (is_user_logged_in() && isset($options['customer_data']) && $options['customer_data']) {
            $user = wp_get_current_user();
            $config['customer'] = array(
                'id' => $user->ID,
                'name' => $user->display_name,
                'email' => $user->user_email,
                'avatar' => get_avatar_url($user->ID),
                'role' => $user->roles[0] ?? 'subscriber'
            );
        }
        
        return $config;
    }
    
    /**
     * Load widget script
     */
    private function load_widget_script($options) {
        $cdn_url = isset($options['cdn_url']) ? $options['cdn_url'] : 'https://cdn.jsdelivr.net/npm/livespark-widget@latest/dist/widget.min.js';
        
        // Output script tag with proper attributes for performance
        echo '<script>';
        echo '(function() {';
        echo 'var script = document.createElement("script");';
        echo 'script.src = "' . esc_js($cdn_url) . '";';
        echo 'script.async = true;';
        echo 'script.defer = true;';
        echo 'script.onload = function() {';
        echo 'if (window.LiveSparkWidget) {';
        echo 'window.LiveSparkWidget.init();';
        echo '}';
        echo '};';
        echo 'script.onerror = function() {';
        echo 'console.warn("LiveSpark: Failed to load widget script");';
        echo '};';
        echo 'document.head.appendChild(script);';
        echo '})();';
        echo '</script>';
    }
    
    /**
     * Enqueue widget styles
     */
    public function enqueue_widget_styles() {
        if (!$this->should_display_widget()) {
            return;
        }
        
        // Add minimal CSS to prevent layout shift
        $css = '
        #livespark-chat-widget {
            position: fixed;
            z-index: 999999;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        #livespark-chat-widget * {
            box-sizing: border-box;
        }
        .livespark-widget-bottom-right {
            bottom: 20px;
            right: 20px;
        }
        .livespark-widget-bottom-left {
            bottom: 20px;
            left: 20px;
        }
        @media (max-width: 768px) {
            .livespark-widget-bottom-right,
            .livespark-widget-bottom-left {
                bottom: 10px;
                right: 10px;
                left: auto;
            }
        }
        ';
        
        wp_add_inline_style('wp-block-library', $css);
    }
    
    /**
     * Add body class for widget
     */
    public function add_body_class($classes) {
        if ($this->should_display_widget()) {
            $classes[] = 'livespark-chat-enabled';
        }
        return $classes;
    }
    
    /**
     * Handle shortcode
     */
    public function shortcode($atts) {
        if (!$this->should_display_widget()) {
            return '';
        }
        
        $atts = shortcode_atts(array(
            'position' => 'inline',
            'style' => 'button'
        ), $atts, 'livespark_chat');
        
        $options = get_option('livespark_chat_options', array());
        $config = $this->get_widget_config($options);
        $config['position'] = $atts['position'];
        $config['style'] = $atts['style'];
        
        $output = '<div class="livespark-chat-shortcode" data-config="' . esc_attr(json_encode($config)) . '"></div>';
        
        // Load script if not already loaded
        static $script_loaded = false;
        if (!$script_loaded) {
            $output .= '<script>';
            $output .= 'if (typeof window.liveSparkShortcodes === "undefined") {';
            $output .= 'window.liveSparkShortcodes = [];';
            $output .= '}';
            $output .= 'window.liveSparkShortcodes.push(document.currentScript.previousElementSibling);';
            $output .= '</script>';
            $script_loaded = true;
        }
        
        return $output;
    }
    
    /**
     * Initialize chat session via AJAX
     */
    public function init_session() {
        // Verify nonce
        if (!wp_verify_nonce($_POST['nonce'], 'livespark_nonce')) {
            wp_send_json_error('Invalid nonce');
        }
        
        // Rate limiting check
        $ip = $_SERVER['REMOTE_ADDR'];
        $transient_key = 'livespark_rate_limit_' . md5($ip);
        $requests = get_transient($transient_key);
        
        if ($requests && $requests > 10) {
            wp_send_json_error('Rate limit exceeded');
        }
        
        // Increment request count
        set_transient($transient_key, ($requests ?: 0) + 1, MINUTE_IN_SECONDS);
        
        // Sanitize input
        $page_url = esc_url_raw($_POST['page_url']);
        $page_title = sanitize_text_field($_POST['page_title']);
        $user_agent = sanitize_text_field($_SERVER['HTTP_USER_AGENT']);
        
        // Generate session data
        $session_data = array(
            'session_id' => wp_generate_uuid4(),
            'page_url' => $page_url,
            'page_title' => $page_title,
            'user_agent' => $user_agent,
            'ip_address' => $ip,
            'timestamp' => current_time('mysql')
        );
        
        // Store session in database (optional)
        global $wpdb;
        $table_name = $wpdb->prefix . 'livespark_sessions';
        
        $wpdb->insert(
            $table_name,
            array(
                'session_id' => $session_data['session_id'],
                'page_url' => $session_data['page_url'],
                'user_agent' => $session_data['user_agent'],
                'ip_address' => $session_data['ip_address']
            ),
            array('%s', '%s', '%s', '%s')
        );
        
        wp_send_json_success($session_data);
    }
    
    /**
     * Get visitor information for session
     */
    private function get_visitor_info() {
        $visitor_info = array(
            'ip' => $_SERVER['REMOTE_ADDR'],
            'user_agent' => $_SERVER['HTTP_USER_AGENT'],
            'referrer' => $_SERVER['HTTP_REFERER'] ?? '',
            'language' => $_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '',
            'screen_resolution' => null, // Will be set by JavaScript
            'timezone' => null, // Will be set by JavaScript
        );
        
        // Add geographic information (if available)
        $geo_data = $this->get_geo_data($visitor_info['ip']);
        if ($geo_data) {
            $visitor_info = array_merge($visitor_info, $geo_data);
        }
        
        return $visitor_info;
    }
    
    /**
     * Get geographic data for IP (basic implementation)
     */
    private function get_geo_data($ip) {
        // Basic IP geolocation - in production you might use a service like MaxMind
        // This is a simplified example
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            // For demo purposes, return mock data
            // In production, implement proper IP geolocation
            return array(
                'country' => 'Unknown',
                'region' => 'Unknown',
                'city' => 'Unknown'
            );
        }
        
        return null;
    }
}