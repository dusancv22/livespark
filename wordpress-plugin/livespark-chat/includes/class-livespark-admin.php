<?php
/**
 * Admin functionality for LiveSpark Chat
 *
 * @package LiveSparkChat
 */

// Prevent direct access
if (!defined('ABSPATH')) {
    exit;
}

/**
 * LiveSpark Admin Class
 */
class LiveSpark_Admin {
    
    /**
     * Constructor
     */
    public function __construct() {
        add_action('admin_menu', array($this, 'add_admin_menu'));
        add_action('admin_init', array($this, 'settings_init'));
        add_action('admin_enqueue_scripts', array($this, 'enqueue_admin_scripts'));
        add_action('wp_ajax_livespark_test_connection', array($this, 'test_connection'));
        add_action('admin_notices', array($this, 'admin_notices'));
    }
    
    /**
     * Add admin menu
     */
    public function add_admin_menu() {
        add_options_page(
            __('LiveSpark Chat Settings', 'livespark-chat'),
            __('LiveSpark Chat', 'livespark-chat'),
            'manage_options',
            'livespark-chat',
            array($this, 'settings_page')
        );
    }
    
    /**
     * Initialize settings
     */
    public function settings_init() {
        register_setting(
            'livespark_chat_settings',
            'livespark_chat_options',
            array($this, 'sanitize_options')
        );
        
        // Connection Settings Section
        add_settings_section(
            'livespark_connection_section',
            __('Connection Settings', 'livespark-chat'),
            array($this, 'connection_section_callback'),
            'livespark_chat_settings'
        );
        
        add_settings_field(
            'supabase_url',
            __('Supabase URL', 'livespark-chat'),
            array($this, 'supabase_url_callback'),
            'livespark_chat_settings',
            'livespark_connection_section'
        );
        
        add_settings_field(
            'supabase_anon_key',
            __('Supabase Anon Key', 'livespark-chat'),
            array($this, 'supabase_anon_key_callback'),
            'livespark_chat_settings',
            'livespark_connection_section'
        );
        
        add_settings_field(
            'website_id',
            __('Website ID', 'livespark-chat'),
            array($this, 'website_id_callback'),
            'livespark_chat_settings',
            'livespark_connection_section'
        );
        
        // Widget Settings Section
        add_settings_section(
            'livespark_widget_section',
            __('Widget Settings', 'livespark-chat'),
            array($this, 'widget_section_callback'),
            'livespark_chat_settings'
        );
        
        add_settings_field(
            'enabled',
            __('Enable Chat Widget', 'livespark-chat'),
            array($this, 'enabled_callback'),
            'livespark_chat_settings',
            'livespark_widget_section'
        );
        
        add_settings_field(
            'position',
            __('Widget Position', 'livespark-chat'),
            array($this, 'position_callback'),
            'livespark_chat_settings',
            'livespark_widget_section'
        );
        
        add_settings_field(
            'primary_color',
            __('Primary Color', 'livespark-chat'),
            array($this, 'primary_color_callback'),
            'livespark_chat_settings',
            'livespark_widget_section'
        );
        
        add_settings_field(
            'show_on_mobile',
            __('Show on Mobile', 'livespark-chat'),
            array($this, 'show_on_mobile_callback'),
            'livespark_chat_settings',
            'livespark_widget_section'
        );
        
        // Advanced Settings Section
        add_settings_section(
            'livespark_advanced_section',
            __('Advanced Settings', 'livespark-chat'),
            array($this, 'advanced_section_callback'),
            'livespark_chat_settings'
        );
        
        add_settings_field(
            'cdn_url',
            __('Widget CDN URL', 'livespark-chat'),
            array($this, 'cdn_url_callback'),
            'livespark_chat_settings',
            'livespark_advanced_section'
        );
        
        add_settings_field(
            'customer_data',
            __('Include Customer Data', 'livespark-chat'),
            array($this, 'customer_data_callback'),
            'livespark_chat_settings',
            'livespark_advanced_section'
        );
        
        add_settings_field(
            'exclude_pages',
            __('Exclude Pages', 'livespark-chat'),
            array($this, 'exclude_pages_callback'),
            'livespark_chat_settings',
            'livespark_advanced_section'
        );
    }
    
    /**
     * Sanitize and validate options
     */
    public function sanitize_options($input) {
        $output = array();
        
        // Sanitize each field
        $output['enabled'] = isset($input['enabled']) ? (bool) $input['enabled'] : false;
        $output['supabase_url'] = isset($input['supabase_url']) ? esc_url_raw(trim($input['supabase_url'])) : '';
        $output['supabase_anon_key'] = isset($input['supabase_anon_key']) ? sanitize_text_field($input['supabase_anon_key']) : '';
        $output['website_id'] = isset($input['website_id']) ? sanitize_text_field($input['website_id']) : '';
        $output['position'] = isset($input['position']) && in_array($input['position'], array('bottom-right', 'bottom-left')) ? $input['position'] : 'bottom-right';
        $output['primary_color'] = isset($input['primary_color']) ? sanitize_hex_color($input['primary_color']) : '#3B82F6';
        $output['cdn_url'] = isset($input['cdn_url']) ? esc_url_raw(trim($input['cdn_url'])) : '';
        $output['customer_data'] = isset($input['customer_data']) ? (bool) $input['customer_data'] : true;
        $output['show_on_mobile'] = isset($input['show_on_mobile']) ? (bool) $input['show_on_mobile'] : true;
        
        // Handle exclude pages
        if (isset($input['exclude_pages'])) {
            $exclude_pages = explode("\n", $input['exclude_pages']);
            $exclude_pages = array_map('trim', $exclude_pages);
            $exclude_pages = array_filter($exclude_pages);
            $output['exclude_pages'] = $exclude_pages;
        } else {
            $output['exclude_pages'] = array();
        }
        
        // Generate website ID if empty
        if (empty($output['website_id'])) {
            $output['website_id'] = 'wp_' . wp_generate_uuid4();
        }
        
        // Validate Supabase URL
        if (!empty($output['supabase_url']) && !filter_var($output['supabase_url'], FILTER_VALIDATE_URL)) {
            add_settings_error(
                'livespark_chat_options',
                'invalid_supabase_url',
                __('Please enter a valid Supabase URL.', 'livespark-chat'),
                'error'
            );
        }
        
        return $output;
    }
    
    /**
     * Enqueue admin scripts and styles
     */
    public function enqueue_admin_scripts($hook) {
        if ('settings_page_livespark-chat' !== $hook) {
            return;
        }
        
        wp_enqueue_style(
            'livespark-admin-css',
            LIVESPARK_CHAT_PLUGIN_URL . 'assets/admin.css',
            array(),
            LIVESPARK_CHAT_VERSION
        );
        
        wp_enqueue_script(
            'livespark-admin-js',
            LIVESPARK_CHAT_PLUGIN_URL . 'assets/admin.js',
            array('jquery'),
            LIVESPARK_CHAT_VERSION,
            true
        );
        
        // Add color picker
        wp_enqueue_style('wp-color-picker');
        wp_enqueue_script('wp-color-picker');
        
        // Localize script
        wp_localize_script('livespark-admin-js', 'livespark_admin', array(
            'ajax_url' => admin_url('admin-ajax.php'),
            'nonce' => wp_create_nonce('livespark_admin_nonce'),
            'strings' => array(
                'testing' => __('Testing connection...', 'livespark-chat'),
                'test_success' => __('Connection successful!', 'livespark-chat'),
                'test_error' => __('Connection failed. Please check your settings.', 'livespark-chat')
            )
        ));
    }
    
    /**
     * Display admin notices
     */
    public function admin_notices() {
        $options = get_option('livespark_chat_options', array());
        
        if (empty($options['supabase_url']) || empty($options['supabase_anon_key'])) {
            echo '<div class="notice notice-warning is-dismissible">';
            echo '<p>';
            printf(
                __('LiveSpark Chat needs to be configured. <a href="%s">Configure now</a>', 'livespark-chat'),
                admin_url('options-general.php?page=livespark-chat')
            );
            echo '</p>';
            echo '</div>';
        }
    }
    
    /**
     * Test Supabase connection via AJAX
     */
    public function test_connection() {
        check_ajax_referer('livespark_admin_nonce', 'nonce');
        
        if (!current_user_can('manage_options')) {
            wp_die(__('You do not have sufficient permissions to access this page.', 'livespark-chat'));
        }
        
        $supabase_url = sanitize_text_field($_POST['supabase_url']);
        $supabase_anon_key = sanitize_text_field($_POST['supabase_anon_key']);
        
        if (empty($supabase_url) || empty($supabase_anon_key)) {
            wp_send_json_error(__('Please provide both Supabase URL and Anon Key.', 'livespark-chat'));
        }
        
        // Test connection to Supabase
        $response = wp_remote_get($supabase_url . '/rest/v1/', array(
            'headers' => array(
                'apikey' => $supabase_anon_key,
                'Authorization' => 'Bearer ' . $supabase_anon_key
            ),
            'timeout' => 10
        ));
        
        if (is_wp_error($response)) {
            wp_send_json_error($response->get_error_message());
        }
        
        $status_code = wp_remote_retrieve_response_code($response);
        
        if ($status_code === 200) {
            wp_send_json_success(__('Connection successful!', 'livespark-chat'));
        } else {
            wp_send_json_error(sprintf(__('Connection failed with status code: %d', 'livespark-chat'), $status_code));
        }
    }
    
    /**
     * Settings page HTML
     */
    public function settings_page() {
        ?>
        <div class="wrap">
            <h1><?php echo esc_html(get_admin_page_title()); ?></h1>
            
            <div class="livespark-admin-header">
                <h2><?php _e('Real-time Customer Engagement Platform', 'livespark-chat'); ?></h2>
                <p><?php _e('Configure your LiveSpark Chat widget to start engaging with your website visitors in real-time.', 'livespark-chat'); ?></p>
            </div>
            
            <form action="options.php" method="post">
                <?php
                settings_fields('livespark_chat_settings');
                do_settings_sections('livespark_chat_settings');
                ?>
                
                <div class="livespark-test-connection">
                    <button type="button" id="test-connection" class="button button-secondary">
                        <?php _e('Test Connection', 'livespark-chat'); ?>
                    </button>
                    <span id="test-result"></span>
                </div>
                
                <?php submit_button(); ?>
            </form>
            
            <div class="livespark-admin-sidebar">
                <div class="livespark-admin-box">
                    <h3><?php _e('Quick Setup Guide', 'livespark-chat'); ?></h3>
                    <ol>
                        <li><?php _e('Create a free Supabase account at supabase.com', 'livespark-chat'); ?></li>
                        <li><?php _e('Create a new project and note your URL and anon key', 'livespark-chat'); ?></li>
                        <li><?php _e('Deploy the LiveSpark database schema', 'livespark-chat'); ?></li>
                        <li><?php _e('Enter your Supabase credentials above', 'livespark-chat'); ?></li>
                        <li><?php _e('Enable the chat widget and customize appearance', 'livespark-chat'); ?></li>
                        <li><?php _e('Deploy the agent dashboard for your team', 'livespark-chat'); ?></li>
                    </ol>
                </div>
                
                <div class="livespark-admin-box">
                    <h3><?php _e('Need Help?', 'livespark-chat'); ?></h3>
                    <ul>
                        <li><a href="https://github.com/dusancv22/livespark" target="_blank"><?php _e('Documentation', 'livespark-chat'); ?></a></li>
                        <li><a href="https://github.com/dusancv22/livespark/issues" target="_blank"><?php _e('Report Issues', 'livespark-chat'); ?></a></li>
                        <li><a href="https://discord.gg/livespark" target="_blank"><?php _e('Community Support', 'livespark-chat'); ?></a></li>
                    </ul>
                </div>
            </div>
        </div>
        <?php
    }
    
    // Section callbacks
    public function connection_section_callback() {
        echo '<p>' . __('Configure your Supabase connection settings. You need a Supabase account to use LiveSpark Chat.', 'livespark-chat') . '</p>';
    }
    
    public function widget_section_callback() {
        echo '<p>' . __('Customize the appearance and behavior of your chat widget.', 'livespark-chat') . '</p>';
    }
    
    public function advanced_section_callback() {
        echo '<p>' . __('Advanced configuration options for power users.', 'livespark-chat') . '</p>';
    }
    
    // Field callbacks
    public function supabase_url_callback() {
        $options = get_option('livespark_chat_options', array());
        $value = isset($options['supabase_url']) ? $options['supabase_url'] : '';
        echo '<input type="url" name="livespark_chat_options[supabase_url]" value="' . esc_attr($value) . '" class="regular-text" placeholder="https://your-project.supabase.co" />';
        echo '<p class="description">' . __('Your Supabase project URL (e.g., https://abcdefg.supabase.co)', 'livespark-chat') . '</p>';
    }
    
    public function supabase_anon_key_callback() {
        $options = get_option('livespark_chat_options', array());
        $value = isset($options['supabase_anon_key']) ? $options['supabase_anon_key'] : '';
        echo '<input type="password" name="livespark_chat_options[supabase_anon_key]" value="' . esc_attr($value) . '" class="regular-text" />';
        echo '<p class="description">' . __('Your Supabase anonymous key (safe to use in frontend code)', 'livespark-chat') . '</p>';
    }
    
    public function website_id_callback() {
        $options = get_option('livespark_chat_options', array());
        $value = isset($options['website_id']) ? $options['website_id'] : '';
        echo '<input type="text" name="livespark_chat_options[website_id]" value="' . esc_attr($value) . '" class="regular-text" />';
        echo '<p class="description">' . __('Unique identifier for this website. Leave empty to auto-generate.', 'livespark-chat') . '</p>';
    }
    
    public function enabled_callback() {
        $options = get_option('livespark_chat_options', array());
        $checked = isset($options['enabled']) ? $options['enabled'] : false;
        echo '<label><input type="checkbox" name="livespark_chat_options[enabled]" value="1"' . checked(1, $checked, false) . ' /> ';
        echo __('Enable the chat widget on your website', 'livespark-chat') . '</label>';
    }
    
    public function position_callback() {
        $options = get_option('livespark_chat_options', array());
        $value = isset($options['position']) ? $options['position'] : 'bottom-right';
        echo '<select name="livespark_chat_options[position]">';
        echo '<option value="bottom-right"' . selected('bottom-right', $value, false) . '>' . __('Bottom Right', 'livespark-chat') . '</option>';
        echo '<option value="bottom-left"' . selected('bottom-left', $value, false) . '>' . __('Bottom Left', 'livespark-chat') . '</option>';
        echo '</select>';
    }
    
    public function primary_color_callback() {
        $options = get_option('livespark_chat_options', array());
        $value = isset($options['primary_color']) ? $options['primary_color'] : '#3B82F6';
        echo '<input type="text" name="livespark_chat_options[primary_color]" value="' . esc_attr($value) . '" class="color-picker" />';
        echo '<p class="description">' . __('Primary color for the chat widget theme', 'livespark-chat') . '</p>';
    }
    
    public function show_on_mobile_callback() {
        $options = get_option('livespark_chat_options', array());
        $checked = isset($options['show_on_mobile']) ? $options['show_on_mobile'] : true;
        echo '<label><input type="checkbox" name="livespark_chat_options[show_on_mobile]" value="1"' . checked(1, $checked, false) . ' /> ';
        echo __('Show chat widget on mobile devices', 'livespark-chat') . '</label>';
    }
    
    public function cdn_url_callback() {
        $options = get_option('livespark_chat_options', array());
        $value = isset($options['cdn_url']) ? $options['cdn_url'] : 'https://cdn.jsdelivr.net/npm/livespark-widget@latest/dist/widget.min.js';
        echo '<input type="url" name="livespark_chat_options[cdn_url]" value="' . esc_attr($value) . '" class="regular-text" />';
        echo '<p class="description">' . __('CDN URL for the chat widget JavaScript file', 'livespark-chat') . '</p>';
    }
    
    public function customer_data_callback() {
        $options = get_option('livespark_chat_options', array());
        $checked = isset($options['customer_data']) ? $options['customer_data'] : true;
        echo '<label><input type="checkbox" name="livespark_chat_options[customer_data]" value="1"' . checked(1, $checked, false) . ' /> ';
        echo __('Include logged-in user data with chat sessions', 'livespark-chat') . '</label>';
        echo '<p class="description">' . __('When enabled, logged-in users\' names and emails will be shared with agents', 'livespark-chat') . '</p>';
    }
    
    public function exclude_pages_callback() {
        $options = get_option('livespark_chat_options', array());
        $value = isset($options['exclude_pages']) && is_array($options['exclude_pages']) ? implode("\n", $options['exclude_pages']) : '';
        echo '<textarea name="livespark_chat_options[exclude_pages]" rows="5" class="regular-text">' . esc_textarea($value) . '</textarea>';
        echo '<p class="description">' . __('URLs or paths where the chat widget should not appear (one per line)', 'livespark-chat') . '</p>';
    }
}