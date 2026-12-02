<?php
/**
 * API functionality for LiveSpark Chat
 *
 * @package LiveSparkChat
 */

// Prevent direct access
if (!defined('ABSPATH')) {
    exit;
}

/**
 * LiveSpark API Class
 */
class LiveSpark_API {
    
    /**
     * Constructor
     */
    public function __construct() {
        add_action('rest_api_init', array($this, 'register_routes'));
        add_action('init', array($this, 'handle_webhook'));
    }
    
    /**
     * Register REST API routes
     */
    public function register_routes() {
        // Register namespace
        register_rest_route('livespark/v1', '/session', array(
            'methods' => 'POST',
            'callback' => array($this, 'create_session'),
            'permission_callback' => '__return_true',
            'args' => array(
                'page_url' => array(
                    'required' => true,
                    'type' => 'string',
                    'validate_callback' => function($param) {
                        return filter_var($param, FILTER_VALIDATE_URL);
                    }
                ),
                'page_title' => array(
                    'required' => false,
                    'type' => 'string',
                    'sanitize_callback' => 'sanitize_text_field'
                )
            )
        ));
        
        register_rest_route('livespark/v1', '/session/(?P<id>[a-zA-Z0-9\-]+)', array(
            'methods' => 'GET',
            'callback' => array($this, 'get_session'),
            'permission_callback' => '__return_true',
            'args' => array(
                'id' => array(
                    'required' => true,
                    'type' => 'string',
                    'validate_callback' => function($param) {
                        return !empty($param) && strlen($param) < 100;
                    }
                )
            )
        ));
        
        register_rest_route('livespark/v1', '/webhook', array(
            'methods' => 'POST',
            'callback' => array($this, 'handle_supabase_webhook'),
            'permission_callback' => array($this, 'verify_webhook_signature')
        ));
        
        register_rest_route('livespark/v1', '/test', array(
            'methods' => 'GET',
            'callback' => array($this, 'test_endpoint'),
            'permission_callback' => function() {
                return current_user_can('manage_options');
            }
        ));
        
        register_rest_route('livespark/v1', '/customer-data', array(
            'methods' => 'GET',
            'callback' => array($this, 'get_customer_data'),
            'permission_callback' => '__return_true'
        ));
    }
    
    /**
     * Create new chat session
     */
    public function create_session($request) {
        // Rate limiting
        $ip = $_SERVER['REMOTE_ADDR'];
        $rate_limit_key = 'livespark_session_' . md5($ip);
        $requests = get_transient($rate_limit_key);
        
        if ($requests && $requests >= 5) {
            return new WP_Error('rate_limit', 'Too many session creation requests', array('status' => 429));
        }
        
        set_transient($rate_limit_key, ($requests ?: 0) + 1, 5 * MINUTE_IN_SECONDS);
        
        // Generate session ID
        $session_id = wp_generate_uuid4();
        
        // Collect session data
        $session_data = array(
            'session_id' => $session_id,
            'website_id' => $this->get_website_id(),
            'page_url' => $request->get_param('page_url'),
            'page_title' => $request->get_param('page_title'),
            'visitor_info' => $this->collect_visitor_info(),
            'created_at' => current_time('mysql'),
            'status' => 'active'
        );
        
        // Add customer data if user is logged in
        if (is_user_logged_in()) {
            $session_data['customer'] = $this->get_customer_info();
        }
        
        // Store session in WordPress database (backup/local copy)
        $this->store_session_locally($session_data);
        
        // Send session data to Supabase via webhook or direct API call
        $supabase_response = $this->send_to_supabase('chat_sessions', $session_data);
        
        if (is_wp_error($supabase_response)) {
            error_log('LiveSpark: Failed to create session in Supabase - ' . $supabase_response->get_error_message());
            // Continue with local session even if Supabase fails
        }
        
        return rest_ensure_response(array(
            'success' => true,
            'session_id' => $session_id,
            'data' => $session_data
        ));
    }
    
    /**
     * Get session data
     */
    public function get_session($request) {
        $session_id = $request->get_param('id');
        
        // Try to get from local database first
        global $wpdb;
        $table_name = $wpdb->prefix . 'livespark_sessions';
        
        $session = $wpdb->get_row(
            $wpdb->prepare("SELECT * FROM $table_name WHERE session_id = %s", $session_id),
            ARRAY_A
        );
        
        if (!$session) {
            return new WP_Error('session_not_found', 'Session not found', array('status' => 404));
        }
        
        return rest_ensure_response(array(
            'success' => true,
            'data' => $session
        ));
    }
    
    /**
     * Handle Supabase webhooks
     */
    public function handle_supabase_webhook($request) {
        $payload = $request->get_json_params();
        
        if (!$payload) {
            return new WP_Error('invalid_payload', 'Invalid JSON payload', array('status' => 400));
        }
        
        // Process different webhook events
        switch ($payload['type'] ?? '') {
            case 'INSERT':
                return $this->handle_insert_webhook($payload);
            
            case 'UPDATE':
                return $this->handle_update_webhook($payload);
            
            case 'DELETE':
                return $this->handle_delete_webhook($payload);
            
            default:
                error_log('LiveSpark: Unknown webhook type - ' . ($payload['type'] ?? 'none'));
                return rest_ensure_response(array('success' => false, 'message' => 'Unknown webhook type'));
        }
    }
    
    /**
     * Verify webhook signature
     */
    public function verify_webhook_signature($request) {
        // Implement webhook signature verification
        // This is a basic implementation - enhance for production
        
        $signature = $request->get_header('X-Webhook-Signature');
        $webhook_secret = get_option('livespark_webhook_secret');
        
        if (!$signature || !$webhook_secret) {
            // For development, allow webhooks without signature
            if (defined('WP_DEBUG') && WP_DEBUG) {
                return true;
            }
            return false;
        }
        
        $payload = $request->get_body();
        $expected_signature = hash_hmac('sha256', $payload, $webhook_secret);
        
        return hash_equals($signature, $expected_signature);
    }
    
    /**
     * Test endpoint for connection verification
     */
    public function test_endpoint($request) {
        $options = get_option('livespark_chat_options', array());
        
        return rest_ensure_response(array(
            'success' => true,
            'message' => 'LiveSpark API is working',
            'version' => LIVESPARK_CHAT_VERSION,
            'wordpress_version' => get_bloginfo('version'),
            'configured' => !empty($options['supabase_url']) && !empty($options['supabase_anon_key']),
            'website_id' => $options['website_id'] ?? 'not_set',
            'timestamp' => current_time('mysql')
        ));
    }
    
    /**
     * Get customer data for logged-in users
     */
    public function get_customer_data($request) {
        if (!is_user_logged_in()) {
            return new WP_Error('not_logged_in', 'User not logged in', array('status' => 401));
        }
        
        $options = get_option('livespark_chat_options', array());
        if (!isset($options['customer_data']) || !$options['customer_data']) {
            return new WP_Error('customer_data_disabled', 'Customer data sharing is disabled', array('status' => 403));
        }
        
        return rest_ensure_response(array(
            'success' => true,
            'data' => $this->get_customer_info()
        ));
    }
    
    /**
     * Get website ID from options
     */
    private function get_website_id() {
        $options = get_option('livespark_chat_options', array());
        return $options['website_id'] ?? wp_generate_uuid4();
    }
    
    /**
     * Collect visitor information
     */
    private function collect_visitor_info() {
        return array(
            'ip_address' => $this->get_client_ip(),
            'user_agent' => $_SERVER['HTTP_USER_AGENT'] ?? '',
            'referrer' => $_SERVER['HTTP_REFERER'] ?? '',
            'language' => $_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '',
            'screen_resolution' => null, // Will be updated by JavaScript
            'timezone' => null, // Will be updated by JavaScript
            'browser_info' => $this->parse_user_agent($_SERVER['HTTP_USER_AGENT'] ?? '')
        );
    }
    
    /**
     * Get customer information for logged-in users
     */
    private function get_customer_info() {
        if (!is_user_logged_in()) {
            return null;
        }
        
        $user = wp_get_current_user();
        
        return array(
            'id' => $user->ID,
            'name' => $user->display_name,
            'email' => $user->user_email,
            'avatar_url' => get_avatar_url($user->ID),
            'role' => $user->roles[0] ?? 'subscriber',
            'registration_date' => $user->user_registered,
            'profile_url' => get_edit_user_link($user->ID),
            'meta' => array(
                'first_name' => get_user_meta($user->ID, 'first_name', true),
                'last_name' => get_user_meta($user->ID, 'last_name', true),
                'description' => get_user_meta($user->ID, 'description', true)
            )
        );
    }
    
    /**
     * Store session locally in WordPress database
     */
    private function store_session_locally($session_data) {
        global $wpdb;
        $table_name = $wpdb->prefix . 'livespark_sessions';
        
        $result = $wpdb->insert(
            $table_name,
            array(
                'session_id' => $session_data['session_id'],
                'visitor_id' => $session_data['visitor_info']['ip_address'] ?? '',
                'page_url' => $session_data['page_url'],
                'user_agent' => $session_data['visitor_info']['user_agent'] ?? '',
                'ip_address' => $session_data['visitor_info']['ip_address'] ?? '',
            ),
            array('%s', '%s', '%s', '%s', '%s')
        );
        
        if ($result === false) {
            error_log('LiveSpark: Failed to store session locally - ' . $wpdb->last_error);
        }
        
        return $result;
    }
    
    /**
     * Send data to Supabase
     */
    private function send_to_supabase($table, $data) {
        $options = get_option('livespark_chat_options', array());
        
        if (empty($options['supabase_url']) || empty($options['supabase_anon_key'])) {
            return new WP_Error('supabase_not_configured', 'Supabase not configured');
        }
        
        $url = rtrim($options['supabase_url'], '/') . '/rest/v1/' . $table;
        
        $response = wp_remote_post($url, array(
            'headers' => array(
                'Content-Type' => 'application/json',
                'apikey' => $options['supabase_anon_key'],
                'Authorization' => 'Bearer ' . $options['supabase_anon_key'],
                'Prefer' => 'return=minimal'
            ),
            'body' => json_encode($data),
            'timeout' => 10
        ));
        
        if (is_wp_error($response)) {
            return $response;
        }
        
        $status_code = wp_remote_retrieve_response_code($response);
        if ($status_code >= 400) {
            return new WP_Error('supabase_error', 'Supabase API error: ' . $status_code);
        }
        
        return $response;
    }
    
    /**
     * Handle INSERT webhook
     */
    private function handle_insert_webhook($payload) {
        $table = $payload['table'] ?? '';
        $record = $payload['record'] ?? array();
        
        switch ($table) {
            case 'chat_messages':
                // Handle new message
                do_action('livespark_new_message', $record);
                break;
            
            case 'chat_sessions':
                // Handle new session
                do_action('livespark_new_session', $record);
                break;
        }
        
        return rest_ensure_response(array('success' => true));
    }
    
    /**
     * Handle UPDATE webhook
     */
    private function handle_update_webhook($payload) {
        $table = $payload['table'] ?? '';
        $record = $payload['record'] ?? array();
        $old_record = $payload['old_record'] ?? array();
        
        switch ($table) {
            case 'chat_sessions':
                // Handle session update (e.g., status change)
                do_action('livespark_session_updated', $record, $old_record);
                break;
        }
        
        return rest_ensure_response(array('success' => true));
    }
    
    /**
     * Handle DELETE webhook
     */
    private function handle_delete_webhook($payload) {
        $table = $payload['table'] ?? '';
        $old_record = $payload['old_record'] ?? array();
        
        // Handle deletions if needed
        do_action('livespark_record_deleted', $table, $old_record);
        
        return rest_ensure_response(array('success' => true));
    }
    
    /**
     * Get real client IP address
     */
    private function get_client_ip() {
        $ip_headers = array(
            'HTTP_CLIENT_IP',
            'HTTP_X_FORWARDED_FOR',
            'HTTP_X_FORWARDED',
            'HTTP_X_CLUSTER_CLIENT_IP',
            'HTTP_FORWARDED_FOR',
            'HTTP_FORWARDED',
            'REMOTE_ADDR'
        );
        
        foreach ($ip_headers as $header) {
            if (!empty($_SERVER[$header])) {
                $ip_list = explode(',', $_SERVER[$header]);
                $ip = trim($ip_list[0]);
                
                if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                    return $ip;
                }
            }
        }
        
        return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    }
    
    /**
     * Parse user agent string
     */
    private function parse_user_agent($user_agent) {
        $browser_info = array(
            'browser' => 'Unknown',
            'version' => 'Unknown',
            'platform' => 'Unknown'
        );
        
        // Simple user agent parsing
        if (preg_match('/Firefox\/([0-9.]+)/', $user_agent, $matches)) {
            $browser_info['browser'] = 'Firefox';
            $browser_info['version'] = $matches[1];
        } elseif (preg_match('/Chrome\/([0-9.]+)/', $user_agent, $matches)) {
            $browser_info['browser'] = 'Chrome';
            $browser_info['version'] = $matches[1];
        } elseif (preg_match('/Safari\/([0-9.]+)/', $user_agent, $matches)) {
            $browser_info['browser'] = 'Safari';
            $browser_info['version'] = $matches[1];
        } elseif (preg_match('/Edge\/([0-9.]+)/', $user_agent, $matches)) {
            $browser_info['browser'] = 'Edge';
            $browser_info['version'] = $matches[1];
        }
        
        // Platform detection
        if (strpos($user_agent, 'Windows') !== false) {
            $browser_info['platform'] = 'Windows';
        } elseif (strpos($user_agent, 'Mac') !== false) {
            $browser_info['platform'] = 'Mac';
        } elseif (strpos($user_agent, 'Linux') !== false) {
            $browser_info['platform'] = 'Linux';
        } elseif (strpos($user_agent, 'Android') !== false) {
            $browser_info['platform'] = 'Android';
        } elseif (strpos($user_agent, 'iPhone') !== false || strpos($user_agent, 'iPad') !== false) {
            $browser_info['platform'] = 'iOS';
        }
        
        return $browser_info;
    }
    
    /**
     * Handle legacy webhook endpoint (for backward compatibility)
     */
    public function handle_webhook() {
        if (!isset($_GET['livespark-webhook'])) {
            return;
        }
        
        // Legacy webhook handling
        $input = file_get_contents('php://input');
        $data = json_decode($input, true);
        
        if (!$data) {
            http_response_code(400);
            echo json_encode(array('error' => 'Invalid JSON'));
            exit;
        }
        
        // Process webhook data
        do_action('livespark_legacy_webhook', $data);
        
        http_response_code(200);
        echo json_encode(array('success' => true));
        exit;
    }
}